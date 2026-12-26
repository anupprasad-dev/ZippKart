from datetime import timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from accounts.models import User

from .models import (notify, Address, CartItem, CashDeposit, Refund, CommissionPayment, Coupon, CouponUse, Order, OrderItem,
                     SellerOrder, Variant)


CENT = Decimal("0.01")


def evaluate_coupon(user, coupon, total):
    """Return the discount for this cart total, or raise a friendly error."""
    if coupon is None or not coupon.is_active:
        raise ValidationError({"detail": "This coupon code is not valid."})
    now = timezone.now()
    if coupon.starts_at and now < coupon.starts_at:
        raise ValidationError({"detail": "This coupon is not active yet."})
    if coupon.expires_at and now > coupon.expires_at:
        raise ValidationError({"detail": "This coupon has expired."})
    if total < coupon.min_order:
        raise ValidationError({"detail": f"Add items worth Rs {coupon.min_order:.0f} or more to use this coupon."})
    if coupon.usage_limit is not None and coupon.uses.count() >= coupon.usage_limit:
        raise ValidationError({"detail": "This coupon has been fully used."})
    if coupon.uses.filter(user=user).count() >= coupon.per_user_limit:
        raise ValidationError({"detail": "You have already used this coupon."})

    if coupon.kind == "percent":
        discount = (total * coupon.value / 100).quantize(CENT, ROUND_HALF_UP)
        if coupon.max_discount is not None:
            discount = min(discount, coupon.max_discount)
    else:
        discount = coupon.value
    return max(min(discount, total - 1), Decimal("0"))  # customer always pays at least Rs 1


def coupon_base(coupon, sums):
    """What the coupon applies to. sums = {seller_id: value of that seller's items in the cart}.
    A Zippkart coupon applies to the whole cart, a seller's coupon only to that seller's items."""
    if coupon is None or not coupon.is_active:
        raise ValidationError({"detail": "This coupon code is not valid."})
    if coupon.seller_id is None:
        return sum(sums.values())
    if coupon.seller_id not in sums:
        raise ValidationError({"detail": f"This coupon works only on products from {coupon.seller.shop_name}."})
    return sums[coupon.seller_id]


def coupon_shares(coupon, discount, seller_ids, sums):
    """How the discount is split between the sellers in the order, in seller_ids order."""
    if coupon.seller_id is not None:  # the seller who made the coupon carries all of it
        return [discount if sid == coupon.seller_id else Decimal("0") for sid in seller_ids]
    return split_discount(discount, sums)


def find_coupon(code, lock=False):
    qs = Coupon.objects.select_for_update(of=("self",)) if lock else Coupon.objects
    qs = qs.select_related("seller")
    return qs.filter(code=(code or "").strip().upper()).first()


def split_discount(discount, amounts):
    """Share a discount between sellers in proportion to what they sell. The shares add up exactly."""
    total, shares = sum(amounts), []
    for amount in amounts[:-1]:
        shares.append((discount * amount / total).quantize(CENT, ROUND_DOWN))
    shares.append(discount - sum(shares))
    return shares


def commission_for(rows, part_sum, share):
    """Zippkart's cut of one seller's part. Each product pays its own category rate, on the price AFTER the coupon."""
    full = sum(v.price * q * v.product.category.commission_percent / 100 for v, q in rows)
    return (full * (part_sum - share) / part_sum).quantize(CENT, ROUND_HALF_UP)


# A sale counts for commission once it is delivered and stays delivered. Cancelled and returned ones never count.
EARNED = ("delivered", "return_rejected")


def commission_ledger(seller_id=None):
    """Per seller: {sales, commission, partner_cash, paid, payouts, due}.

    due > 0: the seller owes Zippkart (they hold cash from their own deliveries and owe the commission).
    due < 0: Zippkart owes the seller (a delivery partner collected the cash, so Zippkart holds it).
        due = commission - partner_cash - paid + payouts
    """
    parts = SellerOrder.objects.filter(status__in=EARNED)
    payments = CommissionPayment.objects.all()
    if seller_id is not None:
        parts, payments = parts.filter(seller_id=seller_id), payments.filter(seller_id=seller_id)
    zero = Decimal("0")
    rows = {}

    def row(sid):
        return rows.setdefault(sid, {"sales": zero, "commission": zero, "partner_cash": zero, "paid": zero, "payouts": zero})

    for r in parts.order_by().values("seller_id").annotate(
            sales=Sum("subtotal"), commission=Sum("commission"),
            partner_cash=Sum("subtotal", filter=Q(delivery_partner__isnull=False))):
        row(r["seller_id"]).update(sales=r["sales"], commission=r["commission"], partner_cash=r["partner_cash"] or zero)
    for r in payments.order_by().values("seller_id", "direction").annotate(total=Sum("amount")):
        row(r["seller_id"])["paid" if r["direction"] == "from_seller" else "payouts"] = r["total"]
    for r in rows.values():
        r["due"] = r["commission"] - r["partner_cash"] - r["paid"] + r["payouts"]
    return rows


def ledger_row(seller_id):
    zero = Decimal("0")
    empty = {"sales": zero, "commission": zero, "partner_cash": zero, "paid": zero, "payouts": zero, "due": zero}
    return commission_ledger(seller_id).get(seller_id, empty)


@transaction.atomic
def record_commission_payment(seller, amount, note, admin, direction="from_seller"):
    User.objects.select_for_update().get(pk=seller.pk)  # one payment at a time per seller
    due = ledger_row(seller.pk)["due"]
    limit = max(due, Decimal("0")) if direction == "from_seller" else max(-due, Decimal("0"))
    if amount > limit:
        who = "owes Zippkart" if direction == "from_seller" else "is owed by Zippkart"
        raise ValidationError({"amount": f"This seller only {who} Rs {limit}."})
    return CommissionPayment.objects.create(seller=seller, amount=amount, note=note, recorded_by=admin, direction=direction)


# ---------- delivery partners ----------
def partner_cash(partner_id=None):
    """Per partner: {collected, deposited, in_hand, delivered}. Cash stays 'in hand' until admin records a deposit."""
    parts = SellerOrder.objects.filter(cash_collected_at__isnull=False)
    deposits = CashDeposit.objects.all()
    if partner_id is not None:
        parts, deposits = parts.filter(delivery_partner_id=partner_id), deposits.filter(partner_id=partner_id)
    zero = Decimal("0")
    rows = {}

    def row(pid):
        return rows.setdefault(pid, {"collected": zero, "deposited": zero, "delivered": 0})

    for r in parts.order_by().values("delivery_partner_id").annotate(total=Sum("subtotal"), n=Count("id")):
        row(r["delivery_partner_id"]).update(collected=r["total"], delivered=r["n"])
    for r in deposits.order_by().values("partner_id").annotate(total=Sum("amount")):
        row(r["partner_id"])["deposited"] = r["total"]
    for r in rows.values():
        r["in_hand"] = r["collected"] - r["deposited"]
    return rows


def partner_row(partner_id):
    zero = Decimal("0")
    return partner_cash(partner_id).get(partner_id, {"collected": zero, "deposited": zero, "in_hand": zero, "delivered": 0})


@transaction.atomic
def record_cash_deposit(partner, amount, note, admin):
    User.objects.select_for_update().get(pk=partner.pk)
    in_hand = partner_row(partner.pk)["in_hand"]
    if amount > max(in_hand, Decimal("0")):
        raise ValidationError({"amount": f"This partner holds only Rs {max(in_hand, Decimal('0'))}."})
    return CashDeposit.objects.create(partner=partner, amount=amount, note=note, recorded_by=admin)


@transaction.atomic
def assign_partner(part_id, partner):
    part = SellerOrder.objects.select_for_update().filter(id=part_id).first()
    if not part:
        raise NotFound("Order not found.")
    if part.status != "confirmed" or part.picked_up_at:
        raise ValidationError({"detail": "A delivery partner can be chosen only after the seller confirms the order, and before the product is picked up."})
    if partner is None or not (partner.role == "delivery" and partner.is_active):
        raise ValidationError({"detail": "Choose an active delivery partner."})
    part.delivery_partner = partner
    part.save(update_fields=["delivery_partner"])
    return part


def _partner_part(partner, part_id):
    part = SellerOrder.objects.select_for_update().filter(id=part_id, delivery_partner=partner).first()
    if not part:
        raise NotFound("Order not found.")
    return part


@transaction.atomic
def partner_pickup(partner, part_id):
    """Partner confirms: 'I took the product from the seller.' The seller can mark it shipped only after this."""
    part = _partner_part(partner, part_id)
    if part.picked_up_at:
        raise ValidationError({"detail": "You already confirmed taking this product."})
    if part.status != "confirmed":
        raise ValidationError({"detail": "This order is not ready for pick-up yet."})
    part.picked_up_at = timezone.now()
    part.save(update_fields=["picked_up_at"])
    return part


@transaction.atomic
def partner_deliver(partner, part_id):
    """Partner confirms: 'Delivered, and I collected the cash.' The seller can mark it delivered only after this.
    The status stays 'shipped' until the seller confirms."""
    part = _partner_part(partner, part_id)
    if part.cash_collected_at:
        raise ValidationError({"detail": "You already confirmed this delivery."})
    if part.status != "shipped":
        raise ValidationError({"detail": "The seller has not marked this order shipped yet."})
    part.cash_collected_at = timezone.now()
    part.save(update_fields=["cash_collected_at"])
    return part


def release_coupon_if_all_cancelled(order, part=None):
    """Give the coupon use back when the order is cancelled. A seller's coupon also comes back when that
    seller's own part is cancelled, because the coupon only ever covered that part."""
    own = part is not None and order.coupon_id and order.coupon.seller_id == part.seller_id
    if own or not order.parts.exclude(status="cancelled").exists():
        CouponUse.objects.filter(order=order).delete()


@transaction.atomic
def place_cod_order(user, address_id, coupon_code=""):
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
        .select_related("product__seller", "product__category")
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

    seller_sums = [sum(v.price * q for v, q in rows) for rows in by_seller.values()]
    coupon, discount = None, Decimal("0")
    if (coupon_code or "").strip():
        coupon = find_coupon(coupon_code, lock=True)  # lock so two buyers cannot pass the usage limit together
        discount = evaluate_coupon(user, coupon, coupon_base(coupon, {s.id: sm for s, sm in zip(by_seller, seller_sums)}))

    snapshot = {f: getattr(address, f) for f in ["full_name", "phone", "line", "city", "state", "pincode"]}
    order = Order.objects.create(customer=user, shipping_address=snapshot, total=total - discount, discount=discount,
                                 coupon=coupon, coupon_code=coupon.code if coupon else "")
    if coupon:
        CouponUse.objects.create(coupon=coupon, user=user, order=order)
    sellers = list(by_seller.items())
    sums = seller_sums
    shares = coupon_shares(coupon, discount, [s.id for s, _ in sellers], sums) if discount else [Decimal("0")] * len(sellers)
    for (seller, rows), part_sum, share in zip(sellers, sums, shares):
        part = SellerOrder.objects.create(order=order, seller=seller, subtotal=part_sum - share, discount=share,
                                           commission=commission_for(rows, part_sum, share))
        for v, q in rows:
            OrderItem.objects.create(seller_order=part, variant=v, product_name=v.product.name,
                                     variant_name=v.name, price=v.price, quantity=q,
                                     commission_percent=v.product.category.commission_percent)
            Variant.objects.filter(id=v.id).update(stock=F("stock") - q)

    CartItem.objects.filter(id__in=[c.id for c in cart]).delete()
    return order


def return_window_open(part):
    return (part.status == "delivered" and part.delivered_at is not None
            and timezone.now() - part.delivered_at <= timedelta(days=SellerOrder.RETURN_DAYS))


def _restock(part):
    for item in part.items.exclude(variant=None):
        Variant.objects.filter(id=item.variant_id).update(stock=F("stock") + item.quantity)


def seller_blocker(part, new_status):
    """Why the seller cannot move this part to new_status yet. Empty text means they can.

    Hand-over rules: a delivery partner must be chosen and confirm taking the product before the seller marks it
    shipped; the partner must confirm the delivery before the seller marks it delivered.
    """
    partner = part.delivery_partner.name if part.delivery_partner_id else ""
    if new_status == "shipped":
        if not part.delivery_partner_id:
            return "Waiting for the admin to choose a delivery partner."
        if not part.picked_up_at:
            return f"Waiting for {partner} to confirm taking the product."
    if new_status == "delivered" and part.delivery_partner_id and not part.cash_collected_at:
        return f"Waiting for {partner} to confirm the delivery."
    if new_status == "cancelled" and part.picked_up_at:
        return "The delivery partner has already taken this product, so it cannot be cancelled now."
    return ""


@transaction.atomic
def record_refund(refund_id, note, admin):
    refund = Refund.objects.select_for_update().filter(id=refund_id).first()
    if not refund:
        raise NotFound("Refund not found.")
    if refund.status == Refund.PAID:
        raise ValidationError({"detail": "This refund is already recorded as paid."})
    refund.status, refund.note, refund.recorded_by, refund.paid_at = Refund.PAID, note, admin, timezone.now()
    refund.save()
    notify(refund.part.order.customer, f"Your refund of ₹{refund.amount} for order #{refund.part.order_id} was paid.", f"/orders/{refund.part_id}")
    return refund


@transaction.atomic
def change_status(part_id, new_status):
    """Used by sellers. Moves a seller's part of an order to its next allowed status."""
    part = SellerOrder.objects.select_for_update(of=("self",)).select_related("delivery_partner").get(id=part_id)
    if new_status not in SellerOrder.NEXT[part.status]:
        raise ValidationError({"detail": f"Cannot change {part.status} to {new_status}."})
    if blocker := seller_blocker(part, new_status):
        raise ValidationError({"detail": blocker})
    if new_status in ("cancelled", "returned"):
        _restock(part)
    if new_status == "returned":
        Refund.objects.get_or_create(part=part, defaults={"amount": part.subtotal})
    if new_status == "delivered":
        part.delivered_at = part.cash_collected_at or timezone.now()  # the 7 day return window starts when the customer got it
    part.status = new_status
    part.save()
    if new_status == "cancelled":
        release_coupon_if_all_cancelled(part.order, part)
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
    if part.picked_up_at:
        raise ValidationError({"detail": "This order can no longer be cancelled because the delivery partner has already taken it."})
    _restock(part)
    part.status = "cancelled"
    part.save(update_fields=["status"])
    release_coupon_if_all_cancelled(part.order, part)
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
