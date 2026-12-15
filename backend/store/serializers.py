from django.db import transaction
from django.db.models import Avg
from rest_framework import serializers

from .services import return_window_open
from .models import Address, CartItem, Category, Order, OrderItem, Product, Review, SellerOrder, Variant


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

    class Meta:
        model = SellerOrder
        fields = ["id", "shop_name", "status", "subtotal", "items", "return_reason", "can_cancel", "can_return"]

    def get_can_cancel(self, part):
        return part.status in ("placed", "confirmed")

    def get_can_return(self, part):
        return return_window_open(part)


class OrderSerializer(serializers.ModelSerializer):
    parts = PartSerializer(many=True, read_only=True)
    customer_email = serializers.CharField(source="customer.email", read_only=True)

    class Meta:
        model = Order
        fields = ["id", "customer_email", "created_at", "total", "payment_method",
                  "shipping_address", "parts"]


class SellerOrderSerializer(PartSerializer):
    order_id = serializers.IntegerField(read_only=True)
    created_at = serializers.DateTimeField(source="order.created_at", read_only=True)
    shipping_address = serializers.JSONField(source="order.shipping_address", read_only=True)
    next_statuses = serializers.SerializerMethodField()

    class Meta(PartSerializer.Meta):
        fields = PartSerializer.Meta.fields + ["order_id", "created_at", "shipping_address", "next_statuses"]

    def get_next_statuses(self, part):
        return SellerOrder.NEXT[part.status]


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
