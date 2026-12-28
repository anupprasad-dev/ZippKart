import re
from decimal import Decimal

from django.conf import settings

from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.db.models import Avg, Count
from rest_framework import serializers

from .services import return_window_open, seller_blocker
from accounts.models import User

from .models import Notification, Address, Banner, Question, CartItem, CashDeposit, Refund, Category, CommissionPayment, Coupon, Order, OrderItem, Product, ProductImage, Review, SellerOrder, Variant


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "is_featured"]


class VariantSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    mrp = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=1)
    discount_percent = serializers.SerializerMethodField()

    class Meta:
        model = Variant
        fields = ["id", "name", "price", "mrp", "discount_percent", "stock"]

    def get_discount_percent(self, v):
        return round((v.mrp - v.price) * 100 / v.mrp) if v.mrp and v.mrp > v.price else 0

    def validate(self, data):
        if data.get("mrp") is not None and data.get("price") is not None and data["mrp"] < data["price"]:
            raise serializers.ValidationError({"mrp": "MRP cannot be lower than the selling price."})
        return data


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "url", "is_cover"]


def valid_image_url(url):
    """Only photos uploaded through our own upload button are accepted, never any link a seller types in."""
    if url.startswith("https://res.cloudinary.com/"):
        return True
    return settings.DEBUG and f"{settings.MEDIA_URL}products/" in url  # local dev storage


def save_images(product, urls, cover):
    """Make the product's photos exactly `urls`, in that order, with one cover (the first photo if none is chosen)."""
    cover = cover or (urls[0] if urls else "")
    existing = {i.url: i for i in product.images.all()}
    product.images.exclude(url__in=urls).delete()
    product.images.update(is_cover=False)  # clear first, because a product may have only one cover
    for position, url in enumerate(urls):
        image = existing.get(url)
        if image:
            image.position, image.is_cover = position, url == cover
            image.save(update_fields=["position", "is_cover"])
        else:
            ProductImage.objects.create(product=product, url=url, position=position, is_cover=url == cover)


class ProductSerializer(serializers.ModelSerializer):
    variants = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()
    category_name = serializers.CharField(source="category.name", read_only=True)
    seller_id = serializers.IntegerField(read_only=True)
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    avg_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()
    highlights = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ["id", "name", "description", "highlights", "specs", "image_url", "images", "category", "category_name",
                  "seller_id", "shop_name", "is_active", "avg_rating", "review_count", "variants"]

    def get_highlights(self, product):
        return [line for line in product.highlights.splitlines() if line.strip()]

    def get_images(self, product):
        # the cover comes first, so the product page opens on the photo the seller chose
        photos = sorted(product.images.all(), key=lambda i: (not i.is_cover, i.position, i.id))
        return ProductImageSerializer(photos, many=True).data

    def _stats(self, product):
        # lists are annotated in the view; single products fall back to one small query
        if not hasattr(product, "avg_rating"):
            agg = product.reviews.aggregate(avg=Avg("rating"))
            product.avg_rating, product.review_count = agg["avg"], product.reviews.count()
        return product

    def get_avg_rating(self, product):
        value = self._stats(product).avg_rating
        return round(value, 1) if value else None

    def get_review_count(self, product):
        return self._stats(product).review_count

    def get_variants(self, product):
        return VariantSerializer([v for v in product.variants.all() if v.is_active], many=True).data


class ProductDetailSerializer(ProductSerializer):
    """The product page: the list fields plus how the ratings are spread and how many questions there are."""
    rating_breakdown = serializers.SerializerMethodField()
    question_count = serializers.SerializerMethodField()

    class Meta(ProductSerializer.Meta):
        fields = ProductSerializer.Meta.fields + ["rating_breakdown", "question_count"]

    def get_rating_breakdown(self, product):
        counts = dict(product.reviews.values_list("rating").annotate(n=Count("id")))
        return {str(star): counts.get(star, 0) for star in (5, 4, 3, 2, 1)}

    def get_question_count(self, product):
        return product.questions.count()


class SpecSerializer(serializers.Serializer):
    key = serializers.CharField(max_length=40, allow_blank=True)
    value = serializers.CharField(max_length=200, allow_blank=True)


class QuestionSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.name", read_only=True)
    text = serializers.CharField(max_length=300, min_length=5)

    class Meta:
        model = Question
        fields = ["id", "text", "answer", "answered_at", "created_at", "user_name"]
        read_only_fields = ["answer", "answered_at", "created_at"]


class SellerQuestionSerializer(QuestionSerializer):
    product_id = serializers.IntegerField(read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta(QuestionSerializer.Meta):
        fields = QuestionSerializer.Meta.fields + ["product_id", "product_name"]


class ProductWriteSerializer(serializers.ModelSerializer):
    variants = VariantSerializer(many=True, allow_empty=False)
    images = serializers.ListField(child=serializers.URLField(max_length=500), required=False,
                                   max_length=Product.MAX_IMAGES, write_only=True)
    cover = serializers.URLField(max_length=500, required=False, allow_blank=True, write_only=True)
    highlights = serializers.ListField(child=serializers.CharField(max_length=120, allow_blank=True), required=False, max_length=8,
                                       write_only=True)
    specs = SpecSerializer(many=True, required=False, max_length=20)

    class Meta:
        model = Product
        fields = ["id", "name", "description", "highlights", "specs", "category", "is_active", "variants", "images", "cover"]

    def validate_highlights(self, lines):
        return "\n".join(line.strip() for line in lines if line.strip())

    def validate_specs(self, rows):
        return [{"key": r["key"].strip(), "value": r["value"].strip()} for r in rows if r["key"].strip() and r["value"].strip()]

    def validate_images(self, urls):
        if len(set(urls)) != len(urls):
            raise serializers.ValidationError("The same photo was added twice.")
        if not all(valid_image_url(u) for u in urls):
            raise serializers.ValidationError("Please add photos with the Upload button.")
        return urls

    def validate(self, data):
        product, urls, cover = self.instance, data.get("images"), data.get("cover")
        visible = data.get("is_active", product.is_active if product else True)
        have = len(urls) if urls is not None else (product.images.count() if product else 0)
        if visible and have < Product.MIN_IMAGES:
            raise serializers.ValidationError({"images": (
                f"A product needs at least {Product.MIN_IMAGES} photos to be visible in the shop (you have {have}). "
                "Add more photos, or untick 'Visible in shop' to save it as a draft.")})
        if cover:
            pool = urls if urls is not None else (list(product.images.values_list("url", flat=True)) if product else [])
            if cover not in pool:
                raise serializers.ValidationError({"cover": "The cover photo must be one of the product's photos."})
        return data

    @transaction.atomic
    def create(self, data):
        variants, urls, cover = data.pop("variants"), data.pop("images", []), data.pop("cover", "")
        product = Product.objects.create(**data)
        for v in variants:
            v.pop("id", None)
            Variant.objects.create(product=product, **v)
        save_images(product, urls, cover)
        return product

    @transaction.atomic
    def update(self, product, data):
        variants, urls, cover = data.pop("variants", None), data.pop("images", None), data.pop("cover", "")
        for key, value in data.items():
            setattr(product, key, value)
        product.save()
        if urls is not None:
            save_images(product, urls, cover)
        elif cover:  # only the cover was changed
            product.images.update(is_cover=False)
            product.images.filter(url=cover).update(is_cover=True)
        if variants is not None:
            keep = []
            for v in variants:
                vid = v.pop("id", None)
                # filtering on product stops a seller editing another seller's variant
                if vid and product.variants.filter(id=vid).update(is_active=True, **v):
                    keep.append(vid)
                else:
                    keep.append(Variant.objects.create(product=product, **v).id)
            product.variants.exclude(id__in=keep).update(is_active=False)
        return product

    def to_representation(self, product):
        return ProductSerializer(Product.objects.get(pk=product.pk)).data


class CartItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(source="variant.product_id", read_only=True)
    product_name = serializers.CharField(source="variant.product.name", read_only=True)
    image_url = serializers.CharField(source="variant.product.image_url", read_only=True)
    variant_name = serializers.CharField(source="variant.name", read_only=True)
    price = serializers.DecimalField(source="variant.price", max_digits=10, decimal_places=2, read_only=True)
    stock = serializers.IntegerField(source="variant.stock", read_only=True)

    class Meta:
        model = CartItem
        fields = ["id", "variant", "quantity", "product_id", "product_name", "image_url",
                  "variant_name", "price", "stock"]


class AddressSerializer(serializers.ModelSerializer):
    phone = serializers.RegexField(r"^[6-9]\d{9}$", error_messages={"invalid": "Enter a 10 digit mobile number."})
    pincode = serializers.RegexField(r"^[1-9]\d{5}$", error_messages={"invalid": "Enter a 6 digit pincode."})

    class Meta:
        model = Address
        fields = ["id", "full_name", "phone", "line", "city", "state", "pincode"]


class OrderItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(source="variant.product_id", read_only=True, default=None)
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ["id", "product_id", "image_url", "product_name", "variant_name", "price", "quantity"]

    def get_image_url(self, item):
        # the product may have been deleted since; the order keeps its own copy of the name and price
        return item.variant.product.image_url if item.variant else ""


class PartSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    can_cancel = serializers.SerializerMethodField()
    can_return = serializers.SerializerMethodField()
    delivery_partner = serializers.IntegerField(source="delivery_partner_id", read_only=True)
    delivery_partner_name = serializers.CharField(source="delivery_partner.name", read_only=True, default="")
    partner_delivered_at = serializers.DateTimeField(source="cash_collected_at", read_only=True)
    refund = serializers.SerializerMethodField()
    history = serializers.SerializerMethodField()

    class Meta:
        model = SellerOrder
        fields = ["id", "history", "shop_name", "status", "subtotal", "discount", "items", "return_reason", "can_cancel", "can_return",
                  "delivery_partner", "delivery_partner_name", "picked_up_at", "partner_delivered_at", "delivered_at", "refund"]

    def get_history(self, part):
        return [{"status": e.status, "at": e.created_at} for e in part.events.all()]

    def get_refund(self, part):
        refund = getattr(part, "refund", None)  # one-to-one: missing means no refund is due
        return refund and {"amount": refund.amount, "status": refund.status, "paid_at": refund.paid_at}

    def get_can_cancel(self, part):
        return part.status in ("placed", "confirmed") and not part.picked_up_at

    def get_can_return(self, part):
        return return_window_open(part)


class OrderSerializer(serializers.ModelSerializer):
    parts = PartSerializer(many=True, read_only=True)
    customer_email = serializers.CharField(source="customer.email", read_only=True)

    class Meta:
        model = Order
        fields = ["id", "customer_email", "created_at", "total", "discount", "coupon_code", "payment_method",
                  "shipping_address", "parts"]


class SellerOrderSerializer(PartSerializer):
    order_id = serializers.IntegerField(read_only=True)
    created_at = serializers.DateTimeField(source="order.created_at", read_only=True)
    shipping_address = serializers.JSONField(source="order.shipping_address", read_only=True)
    next_statuses = serializers.SerializerMethodField()
    waiting_for = serializers.SerializerMethodField()

    class Meta(PartSerializer.Meta):
        fields = PartSerializer.Meta.fields + ["order_id", "created_at", "shipping_address", "next_statuses", "waiting_for", "commission"]

    def get_next_statuses(self, part):
        # only the steps the seller can really take now
        return [x for x in SellerOrder.NEXT[part.status] if not seller_blocker(part, x)]

    def get_waiting_for(self, part):
        # what the seller's main next step is waiting for (cancel is a side step, so it is not counted)
        for x in SellerOrder.NEXT[part.status]:
            if x != "cancelled":
                return seller_blocker(part, x)
        return ""


class ReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.name", read_only=True)

    class Meta:
        model = Review
        fields = ["id", "user_name", "rating", "comment", "created_at"]
        extra_kwargs = {"rating": {"min_value": 1, "max_value": 5}}


class MyReviewSerializer(ReviewSerializer):
    product_id = serializers.IntegerField(read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    image_url = serializers.CharField(source="product.image_url", read_only=True)

    class Meta(ReviewSerializer.Meta):
        fields = ReviewSerializer.Meta.fields + ["product_id", "product_name", "image_url"]


class AdminReviewSerializer(ReviewSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta(ReviewSerializer.Meta):
        fields = ReviewSerializer.Meta.fields + ["product_name"]


class CouponSerializer(serializers.ModelSerializer):
    used_count = serializers.SerializerMethodField()
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True, default="")  # empty = Zippkart coupon

    class Meta:
        model = Coupon
        fields = ["id", "code", "kind", "value", "max_discount", "min_order", "usage_limit",
                  "per_user_limit", "starts_at", "expires_at", "is_active", "used_count", "shop_name"]

    def get_used_count(self, coupon):
        return getattr(coupon, "used_count", None) if hasattr(coupon, "used_count") else coupon.uses.count()

    def validate_code(self, value):
        value = value.strip().upper()
        if not value.isalnum() or not 3 <= len(value) <= 20:
            raise serializers.ValidationError("Use 3 to 20 letters or numbers, no spaces.")
        if Coupon.objects.filter(code=value).exclude(pk=self.instance.pk if self.instance else None).exists():
            raise serializers.ValidationError("This code already exists.")
        return value

    def validate(self, data):
        kind = data.get("kind", getattr(self.instance, "kind", None))
        value = data.get("value", getattr(self.instance, "value", None))
        if kind == "percent" and value is not None and value > 100:
            raise serializers.ValidationError({"value": "A percent coupon cannot be more than 100."})
        start = data.get("starts_at", getattr(self.instance, "starts_at", None))
        end = data.get("expires_at", getattr(self.instance, "expires_at", None))
        if start and end and end <= start:
            raise serializers.ValidationError({"expires_at": "Expiry must be after the start."})
        if kind == "flat":
            data["max_discount"] = None
        return data


class AdminCategorySerializer(CategorySerializer):
    class Meta(CategorySerializer.Meta):
        fields = CategorySerializer.Meta.fields + ["commission_percent"]


class SellerCategorySerializer(AdminCategorySerializer):
    class Meta(AdminCategorySerializer.Meta):
        read_only_fields = ["name", "commission_percent", "is_featured"]


class CommissionPaymentSerializer(serializers.ModelSerializer):
    seller = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(role="seller"))
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    direction = serializers.ChoiceField(choices=CommissionPayment.Direction.choices, default="from_seller")

    class Meta:
        model = CommissionPayment
        fields = ["id", "seller", "shop_name", "amount", "direction", "note", "created_at"]


class DeliveryPartSerializer(serializers.ModelSerializer):
    """What a delivery partner sees: where to go, what to collect. Only for parts assigned to them."""
    order_id = serializers.IntegerField(read_only=True)
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)
    shipping_address = serializers.JSONField(source="order.shipping_address", read_only=True)
    created_at = serializers.DateTimeField(source="order.created_at", read_only=True)
    can_pickup = serializers.SerializerMethodField()
    can_deliver = serializers.SerializerMethodField()

    class Meta:
        model = SellerOrder
        fields = ["id", "order_id", "shop_name", "status", "subtotal", "items", "shipping_address",
                  "created_at", "picked_up_at", "cash_collected_at", "can_pickup", "can_deliver"]

    def get_can_pickup(self, part):
        return part.status == "confirmed" and part.picked_up_at is None

    def get_can_deliver(self, part):
        return part.status == "shipped" and part.cash_collected_at is None


class DeliveryPartnerSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "name", "is_active", "password"]
        extra_kwargs = {"email": {"validators": []}, "password": {"required": False}}

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email=value).exclude(pk=self.instance.pk if self.instance else None).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate(self, data):
        if not self.instance and not data.get("password"):
            raise serializers.ValidationError({"password": "Password is required."})
        if data.get("password"):
            try:
                validate_password(data["password"], User(email=data.get("email", ""), name=data.get("name", "")))
            except DjangoValidationError as e:
                raise serializers.ValidationError({"password": e.messages}) from None
        return data

    def create(self, data):
        data.pop("is_active", None)  # a new partner is always active (HTML form posts send a missing checkbox as False)
        return User.objects.create_user(role="delivery", **data)

    def update(self, partner, data):
        data.pop("password", None)  # passwords are not changed from here
        return super().update(partner, data)


class RefundSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(source="part.order_id", read_only=True)
    customer = serializers.CharField(source="part.order.customer.name", read_only=True)
    customer_email = serializers.CharField(source="part.order.customer.email", read_only=True)
    shop_name = serializers.CharField(source="part.seller.shop_name", read_only=True)
    reason = serializers.CharField(source="part.return_reason", read_only=True)
    items = OrderItemSerializer(source="part.items", many=True, read_only=True)

    class Meta:
        model = Refund
        fields = ["id", "order_id", "customer", "customer_email", "shop_name", "reason", "items", "amount",
                  "status", "note", "created_at", "paid_at"]


class CashDepositSerializer(serializers.ModelSerializer):
    partner = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(role="delivery"))
    partner_name = serializers.CharField(source="partner.name", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = CashDeposit
        fields = ["id", "partner", "partner_name", "amount", "note", "created_at"]


class BannerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Banner
        fields = ["id", "text", "link_label", "link_url", "is_active", "created_at"]
        read_only_fields = ["created_at"]

    def validate_link_url(self, value):
        value = value.strip()
        if value and (not value.startswith("/") or value.startswith("//")):
            raise serializers.ValidationError("Use a link inside the site, starting with a single /, like /?category=3.")
        return value

    def validate(self, data):
        if data.get("link_url") and not data.get("link_label", getattr(self.instance, "link_label", "")):
            raise serializers.ValidationError({"link_label": "Add the button text for this link."})
        return data


GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$")


class SellerProfileSerializer(serializers.ModelSerializer):
    shop_name = serializers.CharField(max_length=100)

    class Meta:
        model = User
        fields = ["shop_name", "shop_description", "gstin"]

    def validate_gstin(self, value):
        value = value.strip().upper()
        if value and not GSTIN_RE.match(value):
            raise serializers.ValidationError("Enter a valid 15-character GSTIN, like 21ABCDE1234F1Z5.")
        return value


class ShopSerializer(serializers.ModelSerializer):
    avg_rating = serializers.FloatField(read_only=True)
    review_count = serializers.IntegerField(read_only=True)
    product_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "shop_name", "shop_description", "avg_rating", "review_count", "product_count"]


class InvoiceSerializer(serializers.ModelSerializer):
    """What a customer prints as the bill for one delivered part of an order."""
    invoice_no = serializers.SerializerMethodField()
    order_id = serializers.IntegerField(read_only=True)
    ordered_at = serializers.DateTimeField(source="order.created_at", read_only=True)
    customer = serializers.CharField(source="order.customer.name", read_only=True)
    address = serializers.JSONField(source="order.shipping_address", read_only=True)
    seller = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()
    items_total = serializers.SerializerMethodField()
    payment = serializers.SerializerMethodField()
    coupon_code = serializers.CharField(source="order.coupon_code", read_only=True)

    class Meta:
        model = SellerOrder
        fields = ["id", "invoice_no", "order_id", "ordered_at", "delivered_at", "customer", "address", "seller", "items",
                  "items_total", "discount", "subtotal", "coupon_code", "payment"]

    def get_invoice_no(self, part):
        return f"ZK-{part.order_id}-{part.id}"

    def get_seller(self, part):
        return {"shop_name": part.seller.shop_name, "gstin": part.seller.gstin}

    def get_items(self, part):
        return [{"name": i.product_name, "variant": i.variant_name, "price": i.price, "quantity": i.quantity,
                 "line_total": i.price * i.quantity} for i in part.items.all()]

    def get_items_total(self, part):
        return sum((i.price * i.quantity for i in part.items.all()), Decimal("0"))

    def get_payment(self, part):
        return "Cash on delivery"


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "text", "link", "is_read", "created_at"]
