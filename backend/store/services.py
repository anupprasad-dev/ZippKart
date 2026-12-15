from django.db import transaction
from django.db.models import F
from rest_framework.exceptions import ValidationError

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


@transaction.atomic
def change_status(part_id, new_status):
    part = SellerOrder.objects.select_for_update().get(id=part_id)
    if new_status not in SellerOrder.NEXT[part.status]:
        raise ValidationError({"detail": f"Cannot change {part.status} to {new_status}."})
    if new_status == "cancelled":
        for item in part.items.exclude(variant=None):
            Variant.objects.filter(id=item.variant_id).update(stock=F("stock") + item.quantity)
    part.status = new_status
    part.save(update_fields=["status"])
    return part
