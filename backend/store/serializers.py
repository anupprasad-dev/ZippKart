from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.db.models import Avg
from rest_framework import serializers

from .services import return_window_open
from accounts.models import User

from .models import Address, CartItem, CashDeposit, Category, CommissionPayment, Coupon, Order, OrderItem, Product, Review, SellerOrder, Variant


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name"]


class VariantSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = Variant
        fields = ["id", "name", "price", "stock"]


class ProductSerializer(serializers.ModelSerializer):
    variants = serializers.SerializerMethodField()
    category_name = serializers.CharField(source="category.name", read_only=True)
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    avg_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ["id", "name", "description", "image_url", "category", "category_name",
                  "shop_name", "is_active", "avg_rating", "review_count", "variants"]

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


class ProductWriteSerializer(serializers.ModelSerializer):
    variants = VariantSerializer(many=True, allow_empty=False)

    class Meta:
        model = Product
        fields = ["id", "name", "description", "image_url", "category", "is_active", "variants"]

    @transaction.atomic
    def create(self, data):
        variants = data.pop("variants")
        product = Product.objects.create(**data)
        for v in variants:
            v.pop("id", None)
            Variant.objects.create(product=product, **v)
        return product

    @transaction.atomic
    def update(self, product, data):
        variants = data.pop("variants", None)
        for key, value in data.items():
            setattr(product, key, value)
        product.save()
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
    class Meta:
        model = OrderItem
        fields = ["id", "product_name", "variant_name", "price", "quantity"]


class PartSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source="seller.shop_name", read_only=True)
    can_cancel = serializers.SerializerMethodField()
    can_return = serializers.SerializerMethodField()
    delivery_partner = serializers.IntegerField(source="delivery_partner_id", read_only=True)
    delivery_partner_name = serializers.CharField(source="delivery_partner.name", read_only=True, default="")

    class Meta:
        model = SellerOrder
        fields = ["id", "shop_name", "status", "subtotal", "discount", "items", "return_reason", "can_cancel", "can_return",
                  "delivery_partner", "delivery_partner_name"]

    def get_can_cancel(self, part):
        return part.status in ("placed", "confirmed")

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

    class Meta(PartSerializer.Meta):
        fields = PartSerializer.Meta.fields + ["order_id", "created_at", "shipping_address", "next_statuses", "commission"]

    def get_next_statuses(self, part):
        # when a Zippkart delivery partner is assigned, only the partner can mark it delivered
        return [x for x in SellerOrder.NEXT[part.status] if not (x == "delivered" and part.delivery_partner_id)]


class ReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.name", read_only=True)

    class Meta:
        model = Review
        fields = ["id", "user_name", "rating", "comment", "created_at"]
        extra_kwargs = {"rating": {"min_value": 1, "max_value": 5}}


class AdminReviewSerializer(ReviewSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta(ReviewSerializer.Meta):
        fields = ReviewSerializer.Meta.fields + ["product_name"]


class CouponSerializer(serializers.ModelSerializer):
    used_count = serializers.SerializerMethodField()

    class Meta:
        model = Coupon
        fields = ["id", "code", "kind", "value", "max_discount", "min_order", "usage_limit",
                  "per_user_limit", "starts_at", "expires_at", "is_active", "used_count"]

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
        read_only_fields = ["name", "commission_percent"]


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
    can_deliver = serializers.SerializerMethodField()

    class Meta:
        model = SellerOrder
        fields = ["id", "order_id", "shop_name", "status", "subtotal", "items", "shipping_address",
                  "created_at", "cash_collected_at", "can_deliver"]

    def get_can_deliver(self, part):
        return part.status == "shipped"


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
                raise serializers.ValidationError({"password": e.messages})
        return data

    def create(self, data):
        data.pop("is_active", None)  # a new partner is always active (HTML form posts send a missing checkbox as False)
        return User.objects.create_user(role="delivery", **data)

    def update(self, partner, data):
        data.pop("password", None)  # passwords are not changed from here
        return super().update(partner, data)


class CashDepositSerializer(serializers.ModelSerializer):
    partner = serializers.PrimaryKeyRelatedField(queryset=User.objects.filter(role="delivery"))
    partner_name = serializers.CharField(source="partner.name", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = CashDeposit
        fields = ["id", "partner", "partner_name", "amount", "note", "created_at"]
