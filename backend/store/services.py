from datetime import timedelta

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from .models import Address, CartItem, Order, OrderItem, SellerOrder, Variant


@transaction.atomic
def place_cod_order(user, address_id):
    address = Address.objects.filter(id=address_id, user=user).first()
    if not address:
        raise ValidationError({"detail": "Please choose a delivery address."})

    # lock the cart so a double click cannot create two orders
    cart = list(CartItem.objects.select_for_update().filter(user=user))
    if not cart:
        raise ValidationError({"detail": "Your cart is empty."})

    # lock stock rows (in id order, to avoid deadlocks) so two buyers cannot take the last item
    variants = {
        v.id: v
        for v in Variant.objects.select_for_update(of=("self",))
        .select_related("product__seller")
        .filter(id__in=[c.variant_id for c in cart])
        .order_by("id")
    }

    by_seller, total = {}, 0
    for item in cart:
        v = variants[item.variant_id]
        seller = v.product.seller
        if not (v.is_active and v.product.is_active and seller.is_active and seller.seller_approved):
            raise ValidationError({"detail": f"{v.product.name} is no longer available. Remove it from the cart."})
        if v.stock < item.quantity:
            raise ValidationError({"detail": f"Only {v.stock} left of {v.product.name} ({v.name})."})
        by_seller.setdefault(seller, []).append((v, item.quantity))
        total += v.price * item.quantity

    snapshot = {f: getattr(address, f) for f in ["full_name", "phone", "line", "city", "state", "pincode"]}
    order = Order.objects.create(customer=user, shipping_address=snapshot, total=total)
    for seller, rows in by_seller.items():
        part = SellerOrder.objects.create(order=order, seller=seller, subtotal=sum(v.price * q for v, q in rows))
        for v, q in rows:
            OrderItem.objects.create(seller_order=part, variant=v, product_name=v.product.name,
                                     variant_name=v.name, price=v.price, quantity=q)
            Variant.objects.filter(id=v.id).update(stock=F("stock") - q)

    CartItem.objects.filter(id__in=[c.id for c in cart]).delete()
    return order


def return_window_open(part):
    return (part.status == "delivered" and part.delivered_at is not None
            and timezone.now() - part.delivered_at <= timedelta(days=SellerOrder.RETURN_DAYS))


def _restock(part):
    for item in part.items.exclude(variant=None):
        Variant.objects.filter(id=item.variant_id).update(stock=F("stock") + item.quantity)


@transaction.atomic
def change_status(part_id, new_status):
    """Used by sellers. Moves a seller's part of an order to its next allowed status."""
    part = SellerOrder.objects.select_for_update().get(id=part_id)
    if new_status not in SellerOrder.NEXT[part.status]:
        raise ValidationError({"detail": f"Cannot change {part.status} to {new_status}."})
    if new_status in ("cancelled", "returned"):
        _restock(part)
    if new_status == "delivered":
        part.delivered_at = timezone.now()
    part.status = new_status
    part.save()
    return part


def _own_part(user, part_id):
    part = (SellerOrder.objects.select_for_update()
            .filter(id=part_id, order__customer=user).first())
    if not part:
        raise NotFound("Order not found.")
    return part


@transaction.atomic
def customer_cancel(user, part_id):
    part = _own_part(user, part_id)
    if part.status not in ("placed", "confirmed"):
        raise ValidationError({"detail": "This order can no longer be cancelled because it is already " + part.status.replace("_", " ") + "."})
    _restock(part)
    part.status = "cancelled"
    part.save(update_fields=["status"])
    return part


@transaction.atomic
def customer_return(user, part_id, reason):
    part = _own_part(user, part_id)
    reason = (reason or "").strip()
    if not reason:
        raise ValidationError({"detail": "Please tell us why you want to return."})
    if not return_window_open(part):
        raise ValidationError({"detail": f"Returns are allowed only within {SellerOrder.RETURN_DAYS} days of delivery."})
    part.status = "return_requested"
    part.return_reason = reason[:300]
    part.save(update_fields=["status", "return_reason"])
    return part


def has_bought(user, product_id):
    """Only customers whose order for this product was delivered may review it."""
    return SellerOrder.objects.filter(
        order__customer=user, status="delivered", items__variant__product_id=product_id).exists()
