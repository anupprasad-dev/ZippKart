import cloudinary.uploader
from django.conf import settings
from django.core.files.storage import default_storage
from decimal import Decimal, InvalidOperation

from django.db import connection
from django.utils import timezone
from django.db.models import Avg, Count, Exists, F, Min, OuterRef, ProtectedError, Q, Sum
from django.shortcuts import get_object_or_404
from PIL import Image
from rest_framework import generics, mixins, viewsets
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.serializers import UserSerializer

from . import serializers as s
from .models import notify, Notification, Address, Banner, Question, CartItem, CashDeposit, Refund, Category, CommissionPayment, Coupon, Order, Product, Review, SellerOrder, Variant, Wishlist
from .permissions import IsAdminRole, IsApprovedSeller, IsCustomer, IsDeliveryPartner
from .services import (assign_partner, commission_ledger, ledger_row, partner_cash, partner_deliver, partner_row,
                       partner_pickup, record_cash_deposit, record_refund, record_commission_payment, change_status, customer_cancel, customer_return, coupon_base, evaluate_coupon, find_coupon,
                       has_bought, place_cod_order)

PRODUCTS = (Product.objects.select_related("category", "seller").prefetch_related("variants", "images")
            .annotate(avg_rating=Avg("reviews__rating"), review_count=Count("reviews", distinct=True))
            .order_by("-created_at", "-id"))  # annotate() drops Meta.ordering, so set it again for stable pages
ORDERS = Order.objects.select_related("customer").prefetch_related("parts__items__variant__product__images", "parts__seller", "parts__delivery_partner", "parts__refund", "parts__events")


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([])
def health(request):
    """For the hosting service's health check and uptime monitors: is the app up and can it reach the database?"""
    try:
        connection.ensure_connection()
    except Exception:
        return Response({"status": "error"}, status=503)
    return Response({"status": "ok"})


# ---------- public ----------
class CategoryList(generics.ListAPIView):
    queryset = Category.objects.all()
    serializer_class = s.CategorySerializer
    permission_classes = [AllowAny]
    pagination_class = None


class ProductViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = s.ProductSerializer
    permission_classes = [AllowAny]

    def get_serializer_class(self):
        return s.ProductDetailSerializer if self.action == "retrieve" else s.ProductSerializer

    def get_queryset(self):
        qs = PRODUCTS.filter(is_active=True, seller__is_active=True, seller__seller_approved=True)
        p = self.request.query_params
        if search := p.get("search"):
            qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search))
        if (category := p.get("category", "")).isdigit():
            qs = qs.filter(category_id=category)
        if (seller := p.get("seller", "")).isdigit():
            qs = qs.filter(seller_id=seller)
        if ids := p.get("ids"):  # "recently viewed": ?ids=3,7,9 (at most 12 numbers)
            qs = qs.filter(id__in=[int(i) for i in ids.split(",") if i.strip().isdigit()][:12])
        # price range and stock look at the options (variants) a customer can really buy
        buyable = Variant.objects.filter(product=OuterRef("pk"), is_active=True)
        for key, lookup in (("min_price", "price__gte"), ("max_price", "price__lte")):
            try:
                buyable = buyable.filter(**{lookup: Decimal(p[key])}) if key in p else buyable
            except (InvalidOperation, ValueError):
                pass  # a mistyped number is ignored, the list is simply not narrowed by it
        if "min_price" in p or "max_price" in p:
            qs = qs.filter(Exists(buyable))
        if p.get("in_stock") in ("1", "true"):
            qs = qs.filter(Exists(Variant.objects.filter(product=OuterRef("pk"), is_active=True, stock__gt=0)))
        try:
            if "min_rating" in p:
                qs = qs.filter(avg_rating__gte=Decimal(p["min_rating"]))
        except (InvalidOperation, ValueError):
            pass
        if p.get("sort") == "rating":
            return qs.order_by(F("avg_rating").desc(nulls_last=True), "-id")
        order = {"price": "min_price", "-price": "-min_price"}.get(p.get("sort"))
        if order:
            qs = qs.annotate(min_price=Min("variants__price", filter=Q(variants__is_active=True)))
            qs = qs.order_by(order, "-id")
        return qs


    def _visible_product(self):
        return get_object_or_404(self.get_queryset(), pk=self.kwargs["pk"])

    @action(detail=True, methods=["get", "post"], url_path="reviews")
    def reviews(self, request, pk=None):
        product = self._visible_product()
        if request.method == "GET":
            page = self.paginate_queryset(product.reviews.select_related("user"))
            return self.get_paginated_response(s.ReviewSerializer(page, many=True).data)
        # POST: only a customer who received this product can rate it, once (re-posting edits)
        if not request.user.is_authenticated or request.user.role != "customer":
            raise PermissionDenied("Only customers can write reviews.")
        if not has_bought(request.user, product.id):
            raise PermissionDenied("You can review a product only after it is delivered to you.")
        data = s.ReviewSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        review, created = Review.objects.update_or_create(
            product=product, user=request.user, defaults=data.validated_data)
        return Response(s.ReviewSerializer(review).data, status=201 if created else 200)

    @action(detail=True, methods=["get", "post"], url_path="questions")
    def questions(self, request, pk=None):
        product = self._visible_product()
        if request.method == "GET":
            page = self.paginate_queryset(product.questions.select_related("user"))
            return self.get_paginated_response(s.QuestionSerializer(page, many=True).data)
        if not request.user.is_authenticated or request.user.role != "customer":
            raise PermissionDenied("Log in as a customer to ask a question.")
        if product.questions.filter(user=request.user, answer="").count() >= 3:
            raise ValidationError({"detail": "You already have 3 questions waiting for an answer on this product."})
        data = s.QuestionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        question = Question.objects.create(product=product, user=request.user, text=data.validated_data["text"].strip())
        notify(product.seller, f"{request.user.name} asked about {product.name}.", "/seller/questions")
        return Response(s.QuestionSerializer(question).data, status=201)

    @action(detail=True, methods=["get"], url_path="my-review", permission_classes=[IsCustomer])
    def my_review(self, request, pk=None):
        product = self._visible_product()
        mine = Review.objects.filter(product=product, user=request.user).first()
        return Response({"can_review": has_bought(request.user, product.id),
                         "review": s.ReviewSerializer(mine).data if mine else None})


# ---------- customer ----------
class ApplyCouponView(APIView):
    """Shows the discount for the current cart. The real check is done again when the order is placed."""
    permission_classes = [IsCustomer]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "coupon"  # stops people guessing codes

    def post(self, request):
        items = CartItem.objects.filter(user=request.user).select_related("variant__product")
        sums = {}
        for i in items:
            sid = i.variant.product.seller_id
            sums[sid] = sums.get(sid, 0) + i.variant.price * i.quantity
        total = sum(sums.values())
        if not total:
            raise ValidationError({"detail": "Your cart is empty."})
        coupon = find_coupon(request.data.get("code"))
        discount = evaluate_coupon(request.user, coupon, coupon_base(coupon, sums))
        return Response({"code": coupon.code, "discount": discount, "total": total - discount,
                         "shop_name": coupon.seller.shop_name if coupon.seller_id else ""})


class WishlistView(APIView):
    permission_classes = [IsCustomer]

    def get(self, request):
        ids = Wishlist.objects.filter(user=request.user).values_list("product_id", flat=True)
        products = PRODUCTS.filter(id__in=ids, is_active=True, seller__is_active=True, seller__seller_approved=True)
        return Response(s.ProductSerializer(products, many=True).data)


class WishlistItemView(APIView):
    permission_classes = [IsCustomer]

    def put(self, request, product_id):
        product = get_object_or_404(Product, id=product_id, is_active=True, seller__seller_approved=True)
        Wishlist.objects.get_or_create(user=request.user, product=product)  # adding twice is harmless
        return Response(status=204)

    def delete(self, request, product_id):
        Wishlist.objects.filter(user=request.user, product_id=product_id).delete()
        return Response(status=204)


def check_quantity(variant, raw):
    try:
        quantity = int(raw)
    except (TypeError, ValueError):
        raise ValidationError({"detail": "Invalid quantity."}) from None
    if quantity < 1:
        raise ValidationError({"detail": "Quantity must be at least 1."})
    if quantity > variant.stock:
        raise ValidationError({"detail": f"Only {variant.stock} in stock."})
    return quantity


class CartViewSet(viewsets.ModelViewSet):
    serializer_class = s.CartItemSerializer
    permission_classes = [IsCustomer]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete"]

    def get_queryset(self):
        return (CartItem.objects.filter(user=self.request.user)
                .select_related("variant__product").prefetch_related("variant__product__images"))

    def create(self, request):
        vid = str(request.data.get("variant", ""))
        if not vid.isdigit():
            raise ValidationError({"detail": "Choose a product option."})
        variant = get_object_or_404(
            Variant, id=vid, is_active=True, product__is_active=True,
            product__seller__seller_approved=True, product__seller__is_active=True)
        item = self.get_queryset().filter(variant=variant).first()
        quantity = check_quantity(variant, request.data.get("quantity", 1))
        total = check_quantity(variant, quantity + (item.quantity if item else 0))
        item, _ = CartItem.objects.update_or_create(
            user=request.user, variant=variant, defaults={"quantity": total})
        return Response(self.get_serializer(item).data, status=201)

    def partial_update(self, request, pk=None):
        item = self.get_object()
        item.quantity = check_quantity(item.variant, request.data.get("quantity"))
        item.save()
        return Response(self.get_serializer(item).data)


class AddressViewSet(viewsets.ModelViewSet):
    serializer_class = s.AddressSerializer
    permission_classes = [IsCustomer]
    pagination_class = None

    def get_queryset(self):
        return Address.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = s.OrderSerializer
    permission_classes = [IsCustomer]

    def get_queryset(self):
        return ORDERS.filter(customer=self.request.user)

    def create(self, request):
        address = str(request.data.get("address", ""))
        order = place_cod_order(request.user, int(address) if address.isdigit() else 0, request.data.get("coupon"))
        return Response(self.get_serializer(ORDERS.get(id=order.id)).data, status=201)

    def _part_response(self, part):
        return Response(s.PartSerializer(SellerOrder.objects.prefetch_related("items").select_related("seller").get(id=part.id)).data)

    @action(detail=False, methods=["get"], url_path=r"parts/(?P<part_id>\d+)")
    def part_detail(self, request, part_id):
        """One seller's part of an order with the order it belongs to: the "order details" page."""
        order = ORDERS.filter(customer=request.user, parts__id=part_id).first()
        if not order:
            raise NotFound("We could not find this order.")
        data = s.OrderSerializer(order).data
        part = next(p for p in data["parts"] if p["id"] == int(part_id))
        return Response({"order": {k: v for k, v in data.items() if k != "parts"} | {"parts_count": len(data["parts"])}, "part": part})

    @action(detail=False, methods=["get"], url_path=r"parts/(?P<part_id>\d+)/invoice")
    def invoice(self, request, part_id):
        part = (SellerOrder.objects.select_related("order__customer", "seller").prefetch_related("items")
                .filter(id=part_id, order__customer=request.user).first())
        if not part:
            raise NotFound("We could not find this invoice.")
        # a bill exists once the product was handed over (also later, if it was returned)
        if part.status not in ("delivered", "return_requested", "returned", "return_rejected") or not part.delivered_at:
            raise ValidationError({"detail": "The invoice is ready after the order is delivered."})
        return Response(s.InvoiceSerializer(part).data)

    @action(detail=False, methods=["post"], url_path=r"parts/(?P<part_id>\d+)/cancel")
    def cancel(self, request, part_id):
        return self._part_response(customer_cancel(request.user, int(part_id)))

    @action(detail=False, methods=["post"], url_path=r"parts/(?P<part_id>\d+)/return")
    def return_item(self, request, part_id):
        return self._part_response(customer_return(request.user, int(part_id), request.data.get("reason")))


class BannerView(APIView):
    """The announcement strip: newest active banner, or null."""
    permission_classes = [AllowAny]

    def get(self, request):
        banner = Banner.objects.filter(is_active=True).first()
        return Response(s.BannerSerializer(banner).data if banner else None)


class ShopView(generics.RetrieveAPIView):
    """Public shop page data for an approved seller."""
    permission_classes = [AllowAny]
    serializer_class = s.ShopSerializer

    def get_queryset(self):
        live = Q(products__is_active=True)
        return (User.objects.filter(role="seller", seller_approved=True, is_active=True)
                .annotate(avg_rating=Avg("products__reviews__rating", filter=live),
                          review_count=Count("products__reviews", filter=live, distinct=True),
                          product_count=Count("products", filter=live, distinct=True)))


class SellerProfileView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsApprovedSeller]
    serializer_class = s.SellerProfileSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return self.request.user


class AdminBannerViewSet(viewsets.ModelViewSet):
    queryset = Banner.objects.all()
    serializer_class = s.BannerSerializer
    permission_classes = [IsAdminRole]
    pagination_class = None


class SellerQuestionViewSet(viewsets.GenericViewSet):
    """Questions on this seller's products. Unanswered ones come first."""
    permission_classes = [IsApprovedSeller]
    serializer_class = s.SellerQuestionSerializer

    def get_queryset(self):
        return Question.objects.filter(product__seller=self.request.user).select_related("user", "product").order_by("-id")

    def list(self, request):
        qs = list(self.get_queryset())
        qs.sort(key=lambda q: (bool(q.answer), -q.id))  # waiting first, newest first
        page = self.paginate_queryset(qs)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    @action(detail=True, methods=["post"])
    def answer(self, request, pk=None):
        question = get_object_or_404(self.get_queryset(), pk=pk)
        text = str(request.data.get("answer", "")).strip()
        if not 2 <= len(text) <= 600:
            raise ValidationError({"answer": "Write an answer of up to 600 characters."})
        question.answer, question.answered_at = text, timezone.now()
        question.save(update_fields=["answer", "answered_at"])
        notify(question.user, f"{question.product.seller.shop_name or 'The seller'} answered your question about {question.product.name}.", f"/product/{question.product_id}")
        return Response(self.get_serializer(question).data)


# ---------- seller ----------
class SellerProductViewSet(viewsets.ModelViewSet):
    permission_classes = [IsApprovedSeller]

    def get_queryset(self):
        return PRODUCTS.filter(seller=self.request.user)

    def get_serializer_class(self):
        return s.ProductSerializer if self.action in ["list", "retrieve"] else s.ProductWriteSerializer

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)

    def perform_destroy(self, product):
        # hide instead of delete, so old orders stay intact
        product.is_active = False
        product.save(update_fields=["is_active"])


class UploadView(APIView):
    permission_classes = [IsApprovedSeller]

    def post(self, request):
        file = request.FILES.get("image")
        if not file or file.size > 5 * 1024 * 1024:
            raise ValidationError({"detail": "Choose an image smaller than 5 MB."})
        try:
            kind = Image.open(file)
            kind.verify()
            ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[kind.format]
        except Exception:
            raise ValidationError({"detail": "Only JPG, PNG or WEBP images are allowed."}) from None
        file.seek(0)

        if cloudinary.config().cloud_name:
            url = cloudinary.uploader.upload(file, folder="zippkart")["secure_url"]
        elif settings.DEBUG:
            file.name = f"upload.{ext}"
            path = default_storage.save(f"products/{file.name}", file)
            url = request.build_absolute_uri(settings.MEDIA_URL + path)
        else:
            raise ValidationError({"detail": "Cloudinary is not configured."})
        return Response({"url": url}, status=201)


class SellerOrderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = s.SellerOrderSerializer
    permission_classes = [IsApprovedSeller]

    def get_queryset(self):
        return (SellerOrder.objects.filter(seller=self.request.user)
                .select_related("order", "seller", "delivery_partner", "refund").prefetch_related("items"))

    @action(detail=True, methods=["post"])
    def status(self, request, pk=None):
        part = change_status(self.get_object().id, request.data.get("status"))
        return Response(self.get_serializer(part).data)


# ---------- admin ----------
class SellerCategoryList(generics.ListAPIView):
    """Sellers can see each category's commission rate before they list a product."""
    queryset = Category.objects.all()
    serializer_class = s.SellerCategorySerializer
    permission_classes = [IsApprovedSeller]
    pagination_class = None


class SellerEarnings(APIView):
    permission_classes = [IsApprovedSeller]

    def get(self, request):
        pending = SellerOrder.objects.filter(seller=request.user, status__in=["placed", "confirmed", "shipped"])
        return Response({**ledger_row(request.user.id),
                         "pending_sales": pending.aggregate(t=Sum("subtotal"))["t"] or 0})


class AdminCommission(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        ledger = commission_ledger()
        zero = {"sales": 0, "commission": 0, "paid": 0, "due": 0}
        sellers = User.objects.filter(role="seller", seller_approved=True).order_by("shop_name")
        return Response([{"seller": u.id, "shop_name": u.shop_name, "email": u.email, **ledger.get(u.id, zero)}
                         for u in sellers])


class AdminCommissionPaymentViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    queryset = CommissionPayment.objects.select_related("seller")
    serializer_class = s.CommissionPaymentSerializer
    permission_classes = [IsAdminRole]

    def create(self, request):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        payment = record_commission_payment(v["seller"], v["amount"], v.get("note", ""), request.user, v["direction"])
        return Response(self.get_serializer(payment).data, status=201)


class AdminStats(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        sales = SellerOrder.objects.filter(status="delivered").aggregate(t=Sum("subtotal"))["t"] or 0
        ledger = commission_ledger()
        return Response({
            "customers": User.objects.filter(role="customer").count(),
            "sellers": User.objects.filter(role="seller").count(),
            "products": Product.objects.filter(is_active=True).count(),
            "orders": Order.objects.count(),
            "delivered_sales": sales,
            "refunds_pending": Refund.objects.filter(status="pending").aggregate(n=Count("id"), total=Sum("amount")),
            "waiting_for_partner": SellerOrder.objects.filter(status="confirmed", delivery_partner__isnull=True).count(),
            "commission_earned": sum(r["commission"] for r in ledger.values()),
            "commission_due": sum(max(r["due"], 0) for r in ledger.values()),          # sellers owe Zippkart
            "payable_to_sellers": sum(max(-r["due"], 0) for r in ledger.values()),    # Zippkart owes sellers
            "cash_with_partners": sum(r["in_hand"] for r in partner_cash().values()),
        })


class AdminUserViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = UserSerializer
    permission_classes = [IsAdminRole]

    def get_queryset(self):
        qs = User.objects.order_by("-id")
        if role := self.request.query_params.get("role"):
            qs = qs.filter(role=role)
        return qs

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._set_approval(True)

    @action(detail=True, methods=["post"])
    def block(self, request, pk=None):
        return self._set_approval(False)

    def _set_approval(self, value):
        user = self.get_object()
        if user.role != "seller":
            raise ValidationError({"detail": "Only sellers can be approved."})
        user.seller_approved = value
        user.save(update_fields=["seller_approved"])
        return Response(self.get_serializer(user).data)


class AdminCategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = s.AdminCategorySerializer
    permission_classes = [IsAdminRole]
    pagination_class = None

    def perform_destroy(self, category):
        try:
            category.delete()
        except ProtectedError:
            raise ValidationError({"detail": "This category has products, so it cannot be deleted."}) from None


class AdminProductViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = PRODUCTS
    serializer_class = s.ProductSerializer
    permission_classes = [IsAdminRole]

    @action(detail=True, methods=["post"])
    def toggle(self, request, pk=None):
        product = self.get_object()
        product.is_active = not product.is_active
        product.save(update_fields=["is_active"])
        return Response(self.get_serializer(product).data)


class SellerCouponViewSet(viewsets.ModelViewSet):
    """A seller's own coupons. They work only on this seller's products, and the seller carries the discount."""
    serializer_class = s.CouponSerializer
    permission_classes = [IsApprovedSeller]
    http_method_names = ["get", "post", "patch"]  # no delete: switch a coupon off instead, history stays

    def get_queryset(self):
        return Coupon.objects.filter(seller=self.request.user).select_related("seller").annotate(used_count=Count("uses")).order_by("-id")

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)


class AdminCouponViewSet(viewsets.ModelViewSet):
    queryset = Coupon.objects.select_related("seller").annotate(used_count=Count("uses")).order_by("-id")
    serializer_class = s.CouponSerializer
    permission_classes = [IsAdminRole]
    http_method_names = ["get", "post", "patch"]  # no delete: switch a coupon off instead, history stays


class AdminReviewViewSet(mixins.DestroyModelMixin, viewsets.ReadOnlyModelViewSet):
    queryset = Review.objects.select_related("user", "product")
    serializer_class = s.AdminReviewSerializer
    permission_classes = [IsAdminRole]



class AdminOrderViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ORDERS
    serializer_class = s.OrderSerializer
    permission_classes = [IsAdminRole]

    @action(detail=False, methods=["post"], url_path=r"parts/(?P<part_id>\d+)/assign")
    def assign(self, request, part_id):
        partner_id = str(request.data.get("partner") or "")
        partner = User.objects.filter(id=partner_id, role="delivery").first() if partner_id.isdigit() else None
        part = assign_partner(int(part_id), partner)  # refuses an empty or unusable choice
        return Response(s.PartSerializer(SellerOrder.objects.select_related("seller", "delivery_partner")
                                         .prefetch_related("items").get(id=part.id)).data)


class AdminDeliveryPartnerViewSet(viewsets.ModelViewSet):
    queryset = User.objects.filter(role="delivery").order_by("name")
    serializer_class = s.DeliveryPartnerSerializer
    permission_classes = [IsAdminRole]
    pagination_class = None
    http_method_names = ["get", "post", "patch"]


class AdminDelivery(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        cash = partner_cash()
        zero = {"collected": 0, "deposited": 0, "in_hand": 0, "delivered": 0}
        partners = User.objects.filter(role="delivery").order_by("name")
        return Response([{"partner": u.id, "name": u.name, "email": u.email, "is_active": u.is_active,
                          **cash.get(u.id, zero)} for u in partners])


class AdminCashDepositViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    queryset = CashDeposit.objects.select_related("partner")
    serializer_class = s.CashDepositSerializer
    permission_classes = [IsAdminRole]

    def create(self, request):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        deposit = record_cash_deposit(v["partner"], v["amount"], v.get("note", ""), request.user)
        return Response(self.get_serializer(deposit).data, status=201)


class AdminRefundViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = s.RefundSerializer
    permission_classes = [IsAdminRole]

    def get_queryset(self):
        qs = Refund.objects.select_related("part__order__customer", "part__seller").prefetch_related("part__items")
        status = self.request.query_params.get("status")
        return qs.filter(status=status) if status in ("pending", "paid") else qs

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        note = str(request.data.get("note", ""))[:200].strip()
        return Response(self.get_serializer(record_refund(int(pk), note, request.user)).data)


# ---------- delivery partner ----------
class DeliveryPartViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = s.DeliveryPartSerializer
    permission_classes = [IsDeliveryPartner]

    def get_queryset(self):
        qs = (SellerOrder.objects.filter(delivery_partner=self.request.user)
              .select_related("order", "seller").prefetch_related("items"))
        if self.request.query_params.get("done"):
            return qs.filter(cash_collected_at__isnull=False).order_by("-cash_collected_at")
        return qs.filter(status__in=["confirmed", "shipped"], cash_collected_at__isnull=True).order_by("id")

    def _fresh(self, part):
        return Response(self.get_serializer(SellerOrder.objects.select_related("order", "seller")
                                            .prefetch_related("items").get(id=part.id)).data)

    @action(detail=True, methods=["post"])
    def pickup(self, request, pk=None):
        return self._fresh(partner_pickup(request.user, int(pk)))

    @action(detail=True, methods=["post"])
    def deliver(self, request, pk=None):
        return self._fresh(partner_deliver(request.user, int(pk)))


class DeliverySummary(APIView):
    permission_classes = [IsDeliveryPartner]

    def get(self, request):
        waiting = SellerOrder.objects.filter(delivery_partner=request.user, status__in=["confirmed", "shipped"],
                                             cash_collected_at__isnull=True).count()
        return Response({**partner_row(request.user.id), "active": waiting})


class MyReviewsView(generics.ListAPIView):
    """Every review the signed-in customer has written."""
    serializer_class = s.MyReviewSerializer
    pagination_class = None

    def get_queryset(self):
        return self.request.user.reviews.select_related("product").order_by("-id")


class NotificationsPollView(APIView):
    """Very small answer for the bell to ask every few seconds: how many unread, and the newest id."""

    def get(self, request):
        mine = Notification.objects.filter(user=request.user)
        newest = mine.values_list("id", flat=True).first()
        return Response({"unread": mine.filter(is_read=False).count(), "latest": newest or 0})


class NotificationsView(APIView):
    """The signed-in person's latest messages. POST marks them read (all, or just one with `id`)."""

    def get(self, request):
        mine = Notification.objects.filter(user=request.user)
        return Response({
            "unread": mine.filter(is_read=False).count(),
            "results": s.NotificationSerializer(mine[:30], many=True).data,
        })

    def post(self, request):
        mine = Notification.objects.filter(user=request.user, is_read=False)
        if request.data.get("id"):
            mine = mine.filter(id=request.data["id"])
        mine.update(is_read=True)
        return Response({"detail": "ok"})
