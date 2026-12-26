from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

User = settings.AUTH_USER_MODEL


class Category(models.Model):
    name = models.CharField(max_length=60, unique=True)
    # Zippkart's cut of every sale in this category. Copied onto each order item, so changing it affects new orders only.
    commission_percent = models.DecimalField(max_digits=5, decimal_places=2, default=10,
                                             validators=[MinValueValidator(0), MaxValueValidator(100)])
    is_featured = models.BooleanField(default=False)  # shown as a tile on the home page

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Product(models.Model):
    MIN_IMAGES = 6   # a product must have at least this many photos to be visible in the shop
    MAX_IMAGES = 10

    seller = models.ForeignKey(User, on_delete=models.CASCADE, related_name="products")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    highlights = models.TextField(blank=True)  # up to 8 short lines, one per line ("Key features" on the product page)
    specs = models.JSONField(default=list, blank=True)  # [{"key": "Material", "value": "Cotton"}, ...]
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.name

    @property
    def image_url(self):
        """The cover photo, the one shown in product lists. Uses prefetched photos when the queryset has them."""
        images = list(self.images.all())
        cover = next((i for i in images if i.is_cover), images[0] if images else None)
        return cover.url if cover else ""


class ProductImage(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    url = models.URLField(max_length=500)
    position = models.PositiveSmallIntegerField(default=0)
    is_cover = models.BooleanField(default=False)  # the seller's choice for the front photo

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(fields=["product"], condition=models.Q(is_cover=True), name="one_cover_per_product"),
            models.UniqueConstraint(fields=["product", "url"], name="unique_photo_per_product"),
        ]


class Variant(models.Model):
    """Size / colour / storage. A simple product has one variant called 'Default'."""
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="variants")
    name = models.CharField(max_length=100, default="Default")
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(1)])
    mrp = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True,
                              help_text="Printed price. Shown struck through, with the % off")
    stock = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["id"]


class CartItem(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="cart_items")
    variant = models.ForeignKey(Variant, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["user", "variant"], name="unique_cart_item")]


class Address(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="addresses")
    full_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=15)
    line = models.CharField(max_length=255)
    city = models.CharField(max_length=80)
    state = models.CharField(max_length=80)
    pincode = models.CharField(max_length=6)

    class Meta:
        ordering = ["-id"]


class Coupon(models.Model):
    class Kind(models.TextChoices):
        PERCENT = "percent"
        FLAT = "flat"

    # empty = a Zippkart coupon for the whole cart; set = a seller's coupon, valid only on that seller's products
    seller = models.ForeignKey(User, null=True, blank=True, on_delete=models.CASCADE, related_name="coupons")
    code = models.CharField(max_length=20, unique=True)  # always stored in capitals
    kind = models.CharField(max_length=10, choices=Kind.choices)
    value = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(1)])
    max_discount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True,
                                       help_text="Upper limit for percent coupons")
    min_order = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    usage_limit = models.PositiveIntegerField(null=True, blank=True, help_text="Total uses. Empty = unlimited")
    per_user_limit = models.PositiveIntegerField(default=1)
    starts_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return self.code


class Order(models.Model):
    customer = models.ForeignKey(User, on_delete=models.PROTECT, related_name="orders")
    shipping_address = models.JSONField()  # snapshot: later address edits must not change old orders
    total = models.DecimalField(max_digits=12, decimal_places=2)  # what the customer pays (after discount)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    coupon = models.ForeignKey(Coupon, null=True, blank=True, on_delete=models.SET_NULL, related_name="orders")
    coupon_code = models.CharField(max_length=20, blank=True)  # snapshot, survives coupon edits
    payment_method = models.CharField(max_length=10, default="COD")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]


class SellerOrder(models.Model):
    """One part of an order per seller; each seller ships and updates their own part."""

    class Status(models.TextChoices):
        PLACED = "placed"
        CONFIRMED = "confirmed"
        SHIPPED = "shipped"
        DELIVERED = "delivered"
        CANCELLED = "cancelled"
        RETURN_REQUESTED = "return_requested"
        RETURNED = "returned"
        RETURN_REJECTED = "return_rejected"

    NEXT = {
        "placed": ["confirmed", "cancelled"],
        "confirmed": ["shipped", "cancelled"],
        "shipped": ["delivered"],
        "delivered": [],
        "cancelled": [],
        "return_requested": ["returned", "return_rejected"],
        "returned": [],
        "return_rejected": [],
    }
    RETURN_DAYS = 7

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="parts")
    seller = models.ForeignKey(User, on_delete=models.PROTECT, related_name="seller_orders")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLACED)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)  # what this seller collects (after discount share)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    commission = models.DecimalField(max_digits=12, decimal_places=2, default=0)  # Zippkart's cut of this part
    # When set, a Zippkart delivery partner (not the seller) delivers this part and collects the COD cash.
    delivery_partner = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="deliveries")
    picked_up_at = models.DateTimeField(null=True, blank=True)       # partner confirmed: "I took the product from the seller"
    cash_collected_at = models.DateTimeField(null=True, blank=True)  # partner confirmed: "delivered, cash collected"
    delivered_at = models.DateTimeField(null=True, blank=True)
    return_reason = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-id"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._logged_status = None if self._state.adding else self.status

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        # keep a dated history of every status, so "See all updates" can show real times
        if self.status != self._logged_status:
            last = self.events.order_by("-id").values_list("status", flat=True).first()
            if last != self.status:  # saving the same status again is not a new step
                SellerOrderEvent.objects.create(part=self, status=self.status)
                notify_about_part(self)
            self._logged_status = self.status


class SellerOrderEvent(models.Model):
    """One dated step in the life of an order part: placed, confirmed, shipped, ..."""

    part = models.ForeignKey(SellerOrder, on_delete=models.CASCADE, related_name="events")
    status = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]


class OrderItem(models.Model):
    seller_order = models.ForeignKey(SellerOrder, on_delete=models.CASCADE, related_name="items")
    variant = models.ForeignKey(Variant, on_delete=models.SET_NULL, null=True)
    product_name = models.CharField(max_length=200)
    variant_name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField()
    commission_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)


class Question(models.Model):
    """A customer's question on a product page. The product's seller answers it, and everyone can read both."""
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="questions")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="questions")
    text = models.CharField(max_length=300)
    answer = models.CharField(max_length=600, blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]


class Banner(models.Model):
    """The announcement strip at the top of the store. The newest active one is shown."""
    text = models.CharField(max_length=160)
    link_label = models.CharField(max_length=30, blank=True)
    link_url = models.CharField(max_length=200, blank=True)  # a path inside the site, like /?category=3
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return self.text


class Wishlist(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="wishlist")
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="wishlisted_by")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]
        constraints = [models.UniqueConstraint(fields=["user", "product"], name="unique_wishlist_item")]


class Review(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="reviews")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reviews")
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-id"]
        constraints = [models.UniqueConstraint(fields=["product", "user"], name="one_review_per_user")]


class CouponUse(models.Model):
    """One row per order that used a coupon. Removed again if the whole order is cancelled."""
    coupon = models.ForeignKey(Coupon, on_delete=models.CASCADE, related_name="uses")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="coupon_uses")
    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="coupon_use")


class CommissionPayment(models.Model):
    """Money moving between a seller and Zippkart. Recorded by admin, never edited.
    from_seller: seller pays commission to Zippkart.  to_seller: Zippkart pays the seller cash it collected for them."""
    class Direction(models.TextChoices):
        FROM_SELLER = "from_seller"
        TO_SELLER = "to_seller"

    direction = models.CharField(max_length=12, choices=Direction.choices, default=Direction.FROM_SELLER)
    seller = models.ForeignKey(User, on_delete=models.PROTECT, related_name="commission_payments")
    amount = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(0.01)])
    note = models.CharField(max_length=200, blank=True)
    recorded_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]


class Refund(models.Model):
    """Money to give back to the customer for a returned COD order. The customer paid cash at the door, so
    Zippkart pays the refund back (cash or UPI) and the admin records here that it was done."""
    PENDING, PAID = "pending", "paid"
    part = models.OneToOneField(SellerOrder, on_delete=models.CASCADE, related_name="refund")
    amount = models.DecimalField(max_digits=12, decimal_places=2)  # what the customer paid for this part
    status = models.CharField(max_length=10, choices=[(PENDING, "Pending"), (PAID, "Paid")], default=PENDING)
    note = models.CharField(max_length=200, blank=True)  # e.g. UPI reference
    recorded_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]


class CashDeposit(models.Model):
    """COD cash a delivery partner handed over to Zippkart. Recorded by admin, never edited."""
    partner = models.ForeignKey(User, on_delete=models.PROTECT, related_name="cash_deposits")
    amount = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(0.01)])
    note = models.CharField(max_length=200, blank=True)
    recorded_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]


class Notification(models.Model):
    """A message for one person: a seller gets new orders and questions, a customer gets order updates and answers."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    text = models.CharField(max_length=300)
    link = models.CharField(max_length=100, blank=True)  # the page to open when it is tapped
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["user", "is_read"])]


def notify(user, text, link=""):
    Notification.objects.create(user=user, text=text[:300], link=link)


# What each new status tells the customer. Statuses the customer causes themselves tell the seller instead.
_TO_CUSTOMER = {
    "confirmed": "was accepted by {shop} and is being packed.",
    "shipped": "from {shop} is on its way.",
    "delivered": "from {shop} was delivered.",
    "returned": "from {shop}: your return was accepted.",
    "return_rejected": "from {shop}: the seller did not accept your return.",
}


def notify_about_part(part):
    order = part.order
    shop = part.seller.shop_name or "the seller"
    ref = f"order #{order.id}"
    if part.status == "placed":
        notify(part.seller, f"New order #{order.id} from {order.customer.name}. Open it to confirm.", "/seller/orders")
    elif part.status == "return_requested":
        notify(part.seller, f"{order.customer.name} asked to return {ref}.", "/seller/orders")
    elif part.status == "cancelled":
        notify(part.seller, f"{ref.capitalize()} was cancelled.", "/seller/orders")
        notify(order.customer, f"Your {ref} from {shop} was cancelled.", f"/orders/{part.id}")
    elif part.status in _TO_CUSTOMER:
        notify(order.customer, f"Your {ref} " + _TO_CUSTOMER[part.status].format(shop=shop), f"/orders/{part.id}")
