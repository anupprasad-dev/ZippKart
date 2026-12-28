from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User

from .models import (Review, Refund, Category, CommissionPayment, Coupon, CouponUse, Order, OrderItem, Product, ProductImage,
                     Review, SellerOrder, Variant)


def photos(n):
    """n photo links that look like our Cloudinary uploads."""
    return [f"https://res.cloudinary.com/demo/image/upload/zippkart/p{i}.jpg" for i in range(n)]


class FlowTests(APITestCase):
    def setUp(self):
        cache.clear()  # the login throttle (20/min) must not leak between tests
        cat = Category.objects.create(name="Fashion")
        self.customer = User.objects.create_user("c@x.com", "pass-Word-123", name="C")
        self.variants, self.sellers = [], []
        for i in (1, 2):
            seller = User.objects.create_user(f"s{i}@x.com", "pass-Word-123", name="S", role="seller",
                                              shop_name=f"Shop {i}", seller_approved=True)
            product = Product.objects.create(seller=seller, category=cat, name=f"Shirt {i}")
            self.variants.append(Variant.objects.create(product=product, name="M", price=100 * i, stock=5))
            self.sellers.append(seller)

    def login(self, user):
        self.client.force_authenticate(user)

    def order(self):
        self.login(self.customer)
        for v in self.variants:
            self.assertEqual(self.client.post("/api/cart/", {"variant": v.id, "quantity": 2}).status_code, 201)
        address = self.client.post("/api/addresses/", {
            "full_name": "C", "phone": "9876543210", "line": "Street 1",
            "city": "Bhubaneswar", "state": "Odisha", "pincode": "751001"}).data
        return self.client.post("/api/orders/", {"address": address["id"]})

    def test_order_splits_by_seller_and_reduces_stock(self):
        res = self.order()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(len(res.data["parts"]), 2)
        self.assertEqual(res.data["total"], "600.00")
        self.variants[0].refresh_from_db()
        self.assertEqual(self.variants[0].stock, 3)
        self.assertEqual(self.client.get("/api/cart/").data, [])

    def test_seller_updates_only_own_part_and_cancel_restocks(self):
        parts = self.order().data["parts"]
        mine = next(p for p in parts if p["shop_name"] == "Shop 1")
        other = next(p for p in parts if p["shop_name"] == "Shop 2")
        self.login(self.sellers[0])
        url = "/api/seller/orders/{}/status/"
        self.assertEqual(self.client.post(url.format(other["id"]), {"status": "confirmed"}).status_code, 404)
        self.assertEqual(self.client.post(url.format(mine["id"]), {"status": "delivered"}).status_code, 400)
        self.assertEqual(self.client.post(url.format(mine["id"]), {"status": "cancelled"}).status_code, 200)
        self.variants[0].refresh_from_db()
        self.assertEqual(self.variants[0].stock, 5)

    def test_out_of_stock_creates_no_order(self):
        self.login(self.customer)
        self.client.post("/api/cart/", {"variant": self.variants[0].id, "quantity": 2})
        Variant.objects.filter(id=self.variants[0].id).update(stock=1)
        address = self.customer.addresses.create(full_name="C", phone="9876543210", line="a",
                                                 city="b", state="c", pincode="751001")
        self.assertEqual(self.client.post("/api/orders/", {"address": address.id}).status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_permissions(self):
        res = self.client.post("/api/auth/register/", {
            "name": "Bad", "email": "bad@x.com", "password": "pass-Word-123", "role": "admin"})
        self.assertEqual(res.status_code, 400)
        self.login(self.customer)
        self.assertEqual(self.client.get("/api/admin/stats/").status_code, 403)
        self.assertEqual(self.client.get("/api/seller/products/").status_code, 403)

    def test_unapproved_seller_and_products_hidden(self):
        seller = self.sellers[0]
        seller.seller_approved = False
        seller.save()
        self.login(seller)
        self.assertEqual(self.client.get("/api/seller/products/").status_code, 403)
        self.assertEqual(self.client.get("/api/products/").data["count"], 1)

    def test_login_and_seller_product_crud(self):
        res = self.client.post("/api/auth/login/", {"email": "S1@x.com", "password": "pass-Word-123"})
        self.assertEqual(res.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        body = {"name": "Phone", "category": Category.objects.get().id, "images": photos(6),
                "variants": [{"name": "128GB", "price": "999", "stock": 3}]}
        res = self.client.post("/api/seller/products/", body, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        # another seller's variant id must not be hijacked
        body["variants"] = [{"id": self.variants[1].id, "name": "x", "price": "1", "stock": 1}]
        self.client.patch(f"/api/seller/products/{res.data['id']}/", body, format="json")
        self.variants[1].refresh_from_db()
        self.assertEqual(self.variants[1].name, "M")
        self.assertEqual(self.client.get("/api/products/?sort=price&search=shirt").data["count"], 2)


    def test_customer_cancel_restocks_and_blocks_after_shipping(self):
        parts = self.order().data["parts"]
        a, b = parts
        res = self.client.post(f"/api/orders/parts/{a['id']}/cancel/")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "cancelled")
        self.assertEqual(Variant.objects.get(product__seller__shop_name=a["shop_name"]).stock, 5)
        # second cancel is refused
        self.assertEqual(self.client.post(f"/api/orders/parts/{a['id']}/cancel/").status_code, 400)
        # shipped parts cannot be cancelled
        SellerOrder.objects.filter(id=b["id"]).update(status="shipped")
        self.assertEqual(self.client.post(f"/api/orders/parts/{b['id']}/cancel/").status_code, 400)

    def test_order_history_records_each_step_with_a_time(self):
        a = self.order().data["parts"][0]
        self.assertEqual([h["status"] for h in a["history"]], ["placed"])
        self.client.post(f"/api/orders/parts/{a['id']}/cancel/")
        mine = next(o for o in self.client.get("/api/orders/").data["results"] if any(p["id"] == a["id"] for p in o["parts"]))
        history = next(p for p in mine["parts"] if p["id"] == a["id"])["history"]
        self.assertEqual([h["status"] for h in history], ["placed", "cancelled"])
        self.assertTrue(all(h["at"] for h in history))

    def test_profile_edit_email_needs_password_and_password_change(self):
        self.login(self.customer)
        me = "/api/auth/me/"
        res = self.client.patch(me, {"name": "New Name", "phone": "9876543210"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["phone"], "9876543210")
        self.assertEqual(self.client.patch(me, {"phone": "12345"}, format="json").status_code, 400)
        # a new email needs the current password
        self.assertEqual(self.client.patch(me, {"email": "new@x.com"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(me, {"email": "new@x.com", "current_password": "wrong"}, format="json").status_code, 400)
        User.objects.create_user("taken@x.com", "pass-Word-123", name="T")
        self.assertEqual(self.client.patch(me, {"email": "Taken@x.com", "current_password": "pass-Word-123"}, format="json").status_code, 400)
        ok = self.client.patch(me, {"email": "New@X.com", "current_password": "pass-Word-123"}, format="json")
        self.assertEqual((ok.status_code, ok.data["email"]), (200, "new@x.com"))
        # role can never be changed here
        self.client.patch(me, {"role": "admin"}, format="json")
        self.assertEqual(self.client.get(me).data["role"], "customer")
        # password change
        pw = "/api/auth/password/"
        self.assertEqual(self.client.post(pw, {"current_password": "bad", "new_password": "Brand-new-pass-77"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(pw, {"current_password": "pass-Word-123", "new_password": "123"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(pw, {"current_password": "pass-Word-123", "new_password": "Brand-new-pass-77"}, format="json").status_code, 200)
        self.assertTrue(User.objects.get(email="new@x.com").check_password("Brand-new-pass-77"))

    def test_my_reviews_lists_only_mine(self):
        self.login(self.customer)
        pid = Product.objects.first().id
        Review.objects.create(product_id=pid, user=self.customer, rating=4, comment="nice")
        other = User.objects.create_user("o2@x.com", "pass-Word-123", name="O")
        Review.objects.create(product_id=pid, user=other, rating=1)
        res = self.client.get("/api/reviews/mine/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([r["comment"] for r in res.data], ["nice"])
        self.assertIn("product_name", res.data[0])

    def test_order_detail_for_one_part_is_private(self):
        a = self.order().data["parts"][0]
        res = self.client.get(f"/api/orders/parts/{a['id']}/")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["part"]["id"], a["id"])
        self.assertEqual(res.data["order"]["parts_count"], 2)
        item = res.data["part"]["items"][0]
        self.assertTrue(item["product_id"])
        self.assertIn("image_url", item)
        other = User.objects.create_user("o3@x.com", "pass-Word-123", name="O")
        self.login(other)
        self.assertEqual(self.client.get(f"/api/orders/parts/{a['id']}/").status_code, 404)

    def test_notifications_go_to_the_right_person(self):
        from .models import Notification
        a, b = self.order().data["parts"]
        seller_a = self.sellers[[x.shop_name for x in self.sellers].index(a["shop_name"])]
        first = Notification.objects.get(user=seller_a)
        self.assertIn("New order", first.text)
        self.assertEqual(first.link, "/seller/orders")
        self.assertFalse(Notification.objects.filter(user=self.customer).exists())
        # seller confirms -> customer is told
        self.login(seller_a)
        self.assertEqual(self.client.post(f"/api/seller/orders/{a['id']}/status/", {"status": "confirmed"}, format="json").status_code, 200)
        told = Notification.objects.filter(user=self.customer)
        self.assertEqual(told.count(), 1)
        self.assertIn("accepted", told[0].text)
        # the small poll answer for the bell matches the list
        res = self.client.get("/api/notifications/poll/")
        self.assertEqual((res.data["unread"], res.data["latest"] > 0), (1, True))
        # list + mark read are private to the owner
        res = self.client.get("/api/notifications/")
        self.assertEqual((res.data["unread"], len(res.data["results"])), (1, 1))  # seller_a: only the new order
        self.login(self.customer)
        res = self.client.get("/api/notifications/")
        self.assertEqual(res.data["unread"], 1)
        self.client.post("/api/notifications/", {"id": first.id}, format="json")  # not mine: ignored
        self.assertFalse(Notification.objects.get(id=first.id).is_read)
        self.client.post("/api/notifications/", {}, format="json")
        self.assertEqual(self.client.get("/api/notifications/").data["unread"], 0)
        # customer cancels the other part -> that seller is told, customer gets a note too
        self.assertEqual(self.client.post(f"/api/orders/parts/{b['id']}/cancel/").status_code, 200)
        seller_b = [x for x in self.sellers if x != seller_a][0]
        self.assertTrue(Notification.objects.filter(user=seller_b, text__contains="cancelled").exists())

    def test_customer_cannot_touch_other_customers_order(self):
        part = self.order().data["parts"][0]
        other = User.objects.create_user("o@x.com", "pass-Word-123", name="O")
        self.login(other)
        self.assertEqual(self.client.post(f"/api/orders/parts/{part['id']}/cancel/").status_code, 404)

    def test_return_flow(self):
        part = self.order().data["parts"][0]
        url = f"/api/orders/parts/{part['id']}/return/"
        # not delivered yet
        self.assertEqual(self.client.post(url, {"reason": "bad"}).status_code, 400)
        seller = SellerOrder.objects.get(id=part["id"]).seller
        SellerOrder.objects.filter(id=part["id"]).update(status="delivered", delivered_at=timezone.now())
        self.assertEqual(self.client.post(url, {"reason": " "}).status_code, 400)
        res = self.client.post(url, {"reason": "Wrong size"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "return_requested")
        # seller accepts -> stock comes back
        stock_before = Variant.objects.get(product__seller=seller).stock
        self.login(seller)
        res = self.client.post(f"/api/seller/orders/{part['id']}/status/", {"status": "returned"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Variant.objects.get(product__seller=seller).stock, stock_before + 2)

    def test_return_window_expires(self):
        part = self.order().data["parts"][0]
        SellerOrder.objects.filter(id=part["id"]).update(
            status="delivered", delivered_at=timezone.now() - timedelta(days=8))
        res = self.client.post(f"/api/orders/parts/{part['id']}/return/", {"reason": "late"})
        self.assertEqual(res.status_code, 400)


    def deliver(self, variant):
        order = Order.objects.create(customer=self.customer, shipping_address={}, total=1)
        part = SellerOrder.objects.create(order=order, seller=variant.product.seller, subtotal=1,
                                          status="delivered", delivered_at=timezone.now())
        OrderItem.objects.create(seller_order=part, variant=variant, product_name="x", variant_name="M", price=1, quantity=1)

    def test_wishlist(self):
        self.login(self.customer)
        pid = self.variants[0].product_id
        for _ in range(2):  # twice on purpose
            self.assertEqual(self.client.put(f"/api/wishlist/{pid}/").status_code, 204)
        self.assertEqual(len(self.client.get("/api/wishlist/").data), 1)
        self.assertEqual(self.client.delete(f"/api/wishlist/{pid}/").status_code, 204)
        self.assertEqual(self.client.get("/api/wishlist/").data, [])
        self.assertEqual(self.client.put("/api/wishlist/99999/").status_code, 404)
        self.login(self.sellers[0])
        self.assertEqual(self.client.put(f"/api/wishlist/{pid}/").status_code, 403)

    def test_review_only_after_delivery_and_once(self):
        pid = self.variants[0].product_id
        url = f"/api/products/{pid}/reviews/"
        self.login(self.customer)
        self.assertFalse(self.client.get(f"{url[:-8]}my-review/").data["can_review"])
        self.assertEqual(self.client.post(url, {"rating": 5}).status_code, 403)
        self.deliver(self.variants[0])
        self.assertTrue(self.client.get(f"/api/products/{pid}/my-review/").data["can_review"])
        self.assertEqual(self.client.post(url, {"rating": 6}).status_code, 400)
        self.assertEqual(self.client.post(url, {"rating": 0}).status_code, 400)
        self.assertEqual(self.client.post(url, {"rating": 4, "comment": "Nice"}).status_code, 201)
        self.assertEqual(self.client.post(url, {"rating": 2, "comment": "Changed"}).status_code, 200)  # edit, not duplicate
        self.assertEqual(Review.objects.count(), 1)
        self.client.force_authenticate(None)
        data = self.client.get(url).data
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["rating"], 2)
        product = self.client.get(f"/api/products/{pid}/").data
        self.assertEqual((product["avg_rating"], product["review_count"]), (2.0, 1))
        self.assertEqual(self.client.get("/api/products/?sort=rating").data["results"][0]["id"], pid)

    def test_other_products_cannot_be_reviewed_and_admin_can_delete(self):
        self.deliver(self.variants[0])
        self.login(self.customer)
        other = self.variants[1].product_id
        self.assertEqual(self.client.post(f"/api/products/{other}/reviews/", {"rating": 5}).status_code, 403)
        self.client.post(f"/api/products/{self.variants[0].product_id}/reviews/", {"rating": 5})
        review = Review.objects.get()
        self.assertEqual(self.client.delete(f"/api/admin/reviews/{review.id}/").status_code, 403)
        admin = User.objects.create_user("a@x.com", "pass-Word-123", name="A", role="admin")
        self.login(admin)
        self.assertEqual(self.client.get("/api/admin/reviews/").data["count"], 1)
        self.assertEqual(self.client.delete(f"/api/admin/reviews/{review.id}/").status_code, 204)
        self.assertEqual(Review.objects.count(), 0)


    # ---------- coupons ----------
    def coupon(self, **kw):
        data = dict(code="SAVE10", kind="percent", value=10, max_discount=25)
        data.update(kw)
        return Coupon.objects.create(**data)

    def place(self, user, code=None):
        """Fill the cart (2 of each variant = Rs 600) and place a COD order."""
        self.login(user)
        user.cart_items.all().delete()  # a failed order keeps the cart, so start clean each time
        for v in self.variants:
            self.client.post("/api/cart/", {"variant": v.id, "quantity": 2})
        address = user.addresses.create(full_name="C", phone="9876543210", line="a", city="b", state="c", pincode="751001")
        body = {"address": address.id}
        if code:
            body["coupon"] = code
        return self.client.post("/api/orders/", body)

    def test_percent_coupon_is_capped_and_split_exactly(self):
        self.coupon()
        res = self.place(self.customer, "save10")  # lower case on purpose; 10% of 600 = 60, capped at 25
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["discount"], "25.00")
        self.assertEqual(res.data["total"], "575.00")
        parts = Order.objects.get().parts.all()
        self.assertEqual(sum(p.subtotal for p in parts), Decimal("575.00"))
        self.assertEqual(sum(p.discount for p in parts), Decimal("25.00"))
        self.assertEqual(CouponUse.objects.count(), 1)

    def test_flat_coupon_and_min_order(self):
        self.coupon(code="FLAT50", kind="flat", value=50, min_order=1000)
        res = self.place(self.customer, "FLAT50")
        self.assertEqual(res.status_code, 400)
        self.assertIn("1000", res.data["detail"])
        self.assertEqual(Order.objects.count(), 0)
        Coupon.objects.update(min_order=500)
        res = self.place(self.customer, "FLAT50")
        self.assertEqual((res.status_code, res.data["total"]), (201, "550.00"))

    def test_bad_coupons_are_refused_and_no_order_is_made(self):
        now = timezone.now()
        self.coupon(code="OFF", is_active=False)
        self.coupon(code="OLD", expires_at=now - timedelta(days=1))
        self.coupon(code="SOON", starts_at=now + timedelta(days=1))
        for code in ["OFF", "OLD", "SOON", "NOPE"]:
            self.assertEqual(self.place(self.customer, code).status_code, 400, code)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.client.get("/api/cart/").data[0]["quantity"], 2)  # cart kept so they can retry

    def test_usage_limits(self):
        self.coupon(usage_limit=1, per_user_limit=1)
        self.assertEqual(self.place(self.customer, "SAVE10").status_code, 201)
        self.assertEqual(self.place(self.customer, "SAVE10").status_code, 400)  # same user again
        other = User.objects.create_user("o@x.com", "pass-Word-123", name="O")
        self.assertEqual(self.place(other, "SAVE10").status_code, 400)  # total limit reached

    def test_cancelling_whole_order_gives_coupon_back(self):
        self.coupon()
        parts = self.place(self.customer, "SAVE10").data["parts"]
        self.client.post(f"/api/orders/parts/{parts[0]['id']}/cancel/")
        self.assertEqual(CouponUse.objects.count(), 1)  # one part still active
        self.client.post(f"/api/orders/parts/{parts[1]['id']}/cancel/")
        self.assertEqual(CouponUse.objects.count(), 0)
        self.assertEqual(self.place(self.customer, "SAVE10").status_code, 201)

    def test_apply_endpoint(self):
        self.coupon()
        self.login(self.customer)
        self.assertEqual(self.client.post("/api/coupons/apply/", {"code": "SAVE10"}).status_code, 400)  # empty cart
        for v in self.variants:
            self.client.post("/api/cart/", {"variant": v.id, "quantity": 2})
        res = self.client.post("/api/coupons/apply/", {"code": "save10"})
        self.assertEqual((res.data["discount"], res.data["total"]), (Decimal("25.00"), Decimal("575.00")))
        self.assertEqual(self.client.post("/api/coupons/apply/", {"code": "WRONG"}).status_code, 400)
        self.login(self.sellers[0])
        self.assertEqual(self.client.post("/api/coupons/apply/", {"code": "SAVE10"}).status_code, 403)

    def test_admin_coupon_management(self):
        body = {"code": "new20", "kind": "percent", "value": "20", "min_order": "0", "per_user_limit": 1}
        self.login(self.customer)
        self.assertEqual(self.client.post("/api/admin/coupons/", body).status_code, 403)
        self.login(User.objects.create_user("a@x.com", "pass-Word-123", name="A", role="admin"))
        res = self.client.post("/api/admin/coupons/", body)
        self.assertEqual((res.status_code, res.data["code"]), (201, "NEW20"))
        self.assertEqual(self.client.post("/api/admin/coupons/", {**body, "code": "NEW20"}).status_code, 400)  # duplicate
        self.assertEqual(self.client.post("/api/admin/coupons/", {**body, "code": "BIG", "value": "101"}).status_code, 400)
        self.assertEqual(self.client.post("/api/admin/coupons/", {**body, "code": "A B"}).status_code, 400)
        self.assertEqual(self.client.patch(f"/api/admin/coupons/{res.data['id']}/", {"is_active": False}).status_code, 200)
        self.assertEqual(self.client.delete(f"/api/admin/coupons/{res.data['id']}/").status_code, 405)


    # ---------- commission ----------
    def set_status(self, part_id, status):
        SellerOrder.objects.filter(id=part_id).update(status=status, delivered_at=timezone.now())

    def test_commission_on_price_after_coupon_and_snapshot(self):
        self.coupon()  # 10% off, max 25 -> parts share 25 as 8.33 / 16.67
        res = self.place(self.customer, "SAVE10")
        parts = {p.subtotal: p for p in SellerOrder.objects.all()}
        # category rate is 10%: 10% of 200 less the discount share (191.67/200), and of 400 (383.33/400)
        self.assertEqual(sorted(p.commission for p in parts.values()), [Decimal("19.17"), Decimal("38.33")])
        self.assertEqual(OrderItem.objects.first().commission_percent, Decimal("10.00"))
        Category.objects.update(commission_percent=50)  # later change must not touch old orders
        self.assertEqual(sorted(p.commission for p in SellerOrder.objects.all()), [Decimal("19.17"), Decimal("38.33")])

    def test_each_category_uses_its_own_rate(self):
        phones = Category.objects.create(name="Mobiles", commission_percent=5)
        seller = self.sellers[0]
        phone = Variant.objects.create(product=Product.objects.create(seller=seller, category=phones, name="Phone"),
                                       name="64GB", price=100, stock=5)
        self.login(self.customer)
        self.client.post("/api/cart/", {"variant": self.variants[0].id, "quantity": 2})  # 200 at 10% = 20
        self.client.post("/api/cart/", {"variant": phone.id, "quantity": 1})              # 100 at 5% = 5
        address = self.customer.addresses.create(full_name="C", phone="9876543210", line="a", city="b", state="c", pincode="751001")
        self.assertEqual(self.client.post("/api/orders/", {"address": address.id}).status_code, 201)
        self.assertEqual(SellerOrder.objects.get().commission, Decimal("25.00"))

    def test_only_delivered_sales_earn_commission_and_payments_are_limited(self):
        part = self.place(self.customer).data["parts"][0]
        sale = Decimal(part["subtotal"])
        owed = sale / 10  # category rate is 10%
        seller = SellerOrder.objects.get(id=part["id"]).seller
        self.login(seller)
        self.assertEqual(self.client.get("/api/seller/earnings/").data["commission"], 0)  # nothing delivered yet
        self.set_status(part["id"], "delivered")
        mine = self.client.get("/api/seller/earnings/").data
        self.assertEqual((mine["sales"], mine["commission"], mine["due"]), (sale, owed, owed))
        self.set_status(part["id"], "returned")  # a returned sale earns nothing
        self.assertEqual(self.client.get("/api/seller/earnings/").data["commission"], 0)
        self.set_status(part["id"], "delivered")

        admin = User.objects.create_user("a@x.com", "pass-Word-123", name="A", role="admin")
        self.login(admin)
        pay = {"seller": seller.id, "amount": str(owed + 10)}
        self.assertEqual(self.client.post("/api/admin/commission/payments/", pay).status_code, 400)  # more than owed
        self.assertEqual(self.client.post("/api/admin/commission/payments/", {**pay, "amount": "0"}).status_code, 400)
        self.assertEqual(self.client.post("/api/admin/commission/payments/", {**pay, "amount": "15", "note": "UPI"}).status_code, 201)
        row = next(r for r in self.client.get("/api/admin/commission/").data if r["seller"] == seller.id)
        self.assertEqual((row["paid"], row["due"]), (Decimal("15.00"), owed - 15))
        self.assertEqual(self.client.get("/api/admin/stats/").data["commission_due"], owed - 15)
        self.assertEqual(self.client.get("/api/admin/commission/payments/").data["count"], 1)

    def test_commission_permissions_and_visibility(self):
        self.login(self.customer)
        for url in ["/api/seller/earnings/", "/api/seller/categories/", "/api/admin/commission/"]:
            self.assertEqual(self.client.get(url).status_code, 403, url)
        self.assertEqual(self.client.post("/api/admin/commission/payments/", {"seller": self.sellers[0].id, "amount": "1"}).status_code, 403)
        self.login(self.sellers[0])
        self.assertEqual(self.client.post("/api/admin/commission/payments/", {"seller": self.sellers[0].id, "amount": "1"}).status_code, 403)
        self.assertIn("commission_percent", self.client.get("/api/seller/categories/").data[0])
        self.client.force_authenticate(None)
        self.assertNotIn("commission_percent", self.client.get("/api/categories/").data[0])  # public list hides it
        self.login(self.customer)
        self.place(self.customer)
        order = self.client.get("/api/orders/").data["results"][0]
        self.assertNotIn("commission", order["parts"][0])  # customers never see commission

    def test_admin_can_change_category_rate(self):
        admin = User.objects.create_user("a@x.com", "pass-Word-123", name="A", role="admin")
        self.login(admin)
        cat = Category.objects.get()
        self.assertEqual(self.client.patch(f"/api/admin/categories/{cat.id}/", {"commission_percent": "12.5"}).status_code, 200)
        self.assertEqual(self.client.patch(f"/api/admin/categories/{cat.id}/", {"commission_percent": "101"}).status_code, 400)
        cat.refresh_from_db()
        self.assertEqual(cat.commission_percent, Decimal("12.50"))

    # ---------- delivery partners ----------
    def admin_user(self):
        return User.objects.create_user("a@x.com", "pass-Word-123", name="A", role="admin")

    def partner(self, email="d@x.com"):
        return User.objects.create_user(email, "pass-Word-123", name="Dev", role="delivery")

    def test_admin_creates_partner_and_nobody_else_can(self):
        body = {"name": "Dev", "email": "Dev@x.com", "password": "pass-Word-123"}
        self.login(self.customer)
        self.assertEqual(self.client.post("/api/admin/delivery-partners/", body).status_code, 403)
        self.login(self.admin_user())
        self.assertEqual(self.client.post("/api/admin/delivery-partners/", {**body, "password": "123"}).status_code, 400)  # weak
        self.assertEqual(self.client.post("/api/admin/delivery-partners/", {**body, "password": ""}).status_code, 400)
        res = self.client.post("/api/admin/delivery-partners/", body)
        self.assertEqual(res.status_code, 201, res.data)
        self.assertNotIn("password", res.data)
        self.assertEqual(self.client.post("/api/admin/delivery-partners/", body).status_code, 400)  # duplicate email
        # the public register form still cannot make a partner
        self.client.force_authenticate(None)
        bad = self.client.post("/api/auth/register/", {"name": "x", "email": "x@x.com", "password": "pass-Word-123", "role": "delivery"})
        self.assertEqual(bad.status_code, 400)
        login = self.client.post("/api/auth/login/", {"email": "dev@x.com", "password": "pass-Word-123"})
        self.assertEqual(login.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        self.assertEqual(self.client.get("/api/auth/me/").data["role"], "delivery")
        # a blocked partner cannot log in
        User.objects.filter(email="dev@x.com").update(is_active=False)
        self.client.credentials()
        self.assertEqual(self.client.post("/api/auth/login/", {"email": "dev@x.com", "password": "pass-Word-123"}).status_code, 401)

    def test_assign_pickup_ship_deliver_handshake(self):
        part = self.place(self.customer).data["parts"][0]
        pid = part["id"]
        dev, other = self.partner(), self.partner("e@x.com")
        admin = self.admin_user()
        self.login(admin)
        url = f"/api/admin/orders/parts/{pid}/assign/"
        self.assertEqual(self.client.post(url, {"partner": dev.id}).status_code, 400)  # still 'placed'
        self.set_status(pid, "confirmed")
        self.assertEqual(self.client.get("/api/admin/stats/").data["waiting_for_partner"], 1)
        self.assertEqual(self.client.post(url, {"partner": self.customer.id}).status_code, 400)  # not a partner
        self.assertEqual(self.client.post(url, {"partner": 99999}).status_code, 400)
        self.assertEqual(self.client.post(url, {}).status_code, 400)  # a partner is a must
        res = self.client.post(url, {"partner": dev.id})
        self.assertEqual((res.status_code, res.data["delivery_partner_name"]), (200, "Dev"))
        self.assertEqual(self.client.get("/api/admin/stats/").data["waiting_for_partner"], 0)

        seller = SellerOrder.objects.get(id=pid).seller
        status_url = f"/api/seller/orders/{pid}/status/"
        # seller cannot ship before the partner confirms taking the product
        self.login(seller)
        row = self.client.get("/api/seller/orders/").data["results"][0]
        self.assertNotIn("shipped", row["next_statuses"])
        self.assertIn("Dev", row["waiting_for"])
        self.assertEqual(self.client.post(status_url, {"status": "shipped"}).status_code, 400)
        # partner cannot deliver what is not shipped, and others cannot touch the job
        self.login(dev)
        self.assertEqual(self.client.post(f"/api/delivery/parts/{pid}/deliver/").status_code, 400)
        self.login(other)
        self.assertEqual(self.client.post(f"/api/delivery/parts/{pid}/pickup/").status_code, 404)
        self.login(dev)
        listed = self.client.get("/api/delivery/parts/").data["results"][0]
        self.assertEqual(listed["shipping_address"]["city"], "b")
        self.assertEqual((listed["can_pickup"], listed["can_deliver"]), (True, False))
        res = self.client.post(f"/api/delivery/parts/{pid}/pickup/")
        self.assertEqual((res.status_code, res.data["can_pickup"]), (200, False))
        self.assertEqual(self.client.post(f"/api/delivery/parts/{pid}/pickup/").status_code, 400)  # not twice
        # after pick-up the order can no longer be cancelled, by the seller or the customer
        self.login(seller)
        row = self.client.get("/api/seller/orders/").data["results"][0]
        self.assertEqual(row["next_statuses"], ["shipped"])
        self.assertEqual(self.client.post(status_url, {"status": "cancelled"}).status_code, 400)
        self.login(self.customer)
        shown = [p for p in self.client.get("/api/orders/").data["results"][0]["parts"] if p["id"] == pid][0]
        self.assertFalse(shown["can_cancel"])
        self.assertEqual(self.client.post(f"/api/orders/parts/{pid}/cancel/").status_code, 400)
        # partner cannot be changed after pick-up
        self.login(admin)
        self.assertEqual(self.client.post(url, {"partner": other.id}).status_code, 400)

        self.login(seller)
        self.assertEqual(self.client.post(status_url, {"status": "shipped"}).status_code, 200)
        # seller cannot mark delivered before the partner confirms the delivery
        row = self.client.get("/api/seller/orders/").data["results"][0]
        self.assertEqual(row["next_statuses"], [])
        self.assertEqual(self.client.post(status_url, {"status": "delivered"}).status_code, 400)

        self.login(dev)
        self.assertTrue(self.client.get("/api/delivery/parts/").data["results"][0]["can_deliver"])
        res = self.client.post(f"/api/delivery/parts/{pid}/deliver/")
        self.assertEqual((res.status_code, res.data["status"]), (200, "shipped"))  # the seller closes it last
        self.assertEqual(self.client.post(f"/api/delivery/parts/{pid}/deliver/").status_code, 400)  # not twice
        self.assertEqual(self.client.get("/api/delivery/parts/").data["count"], 0)
        self.assertEqual(self.client.get("/api/delivery/parts/?done=1").data["count"], 1)
        # cash is with the partner now, but the sale is not final until the seller confirms
        self.assertEqual(self.client.get("/api/delivery/summary/").data["in_hand"], Decimal(part["subtotal"]))

        self.login(seller)
        row = self.client.get("/api/seller/orders/").data["results"][0]
        self.assertEqual(row["next_statuses"], ["delivered"])
        res = self.client.post(status_url, {"status": "delivered"})
        self.assertEqual((res.status_code, res.data["status"]), (200, "delivered"))
        done = SellerOrder.objects.get(id=pid)
        self.assertEqual(done.delivered_at, done.cash_collected_at)
        self.login(self.customer)  # customer sees who delivered
        shown = [p for p in self.client.get("/api/orders/").data["results"][0]["parts"] if p["id"] == pid][0]
        self.assertEqual(shown["delivery_partner_name"], "Dev")
        self.assertIsNotNone(shown["partner_delivered_at"])

    def test_seller_cannot_ship_without_a_partner(self):
        part = self.place(self.customer).data["parts"][0]
        self.set_status(part["id"], "confirmed")
        seller = SellerOrder.objects.get(id=part["id"]).seller
        self.login(seller)
        row = self.client.get("/api/seller/orders/").data["results"][0]
        self.assertIn("admin", row["waiting_for"])
        res = self.client.post(f"/api/seller/orders/{part['id']}/status/", {"status": "shipped"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(SellerOrder.objects.get(id=part["id"]).status, "confirmed")

    def test_partner_cannot_pickup_unconfirmed_and_only_own_jobs_are_listed(self):
        part = self.place(self.customer).data["parts"][0]
        dev = self.partner()
        SellerOrder.objects.filter(id=part["id"]).update(delivery_partner=dev)  # status is still 'placed'
        self.login(dev)
        self.assertEqual(self.client.post(f"/api/delivery/parts/{part['id']}/pickup/").status_code, 400)
        self.login(self.customer)
        self.assertEqual(self.client.post(f"/api/delivery/parts/{part['id']}/pickup/").status_code, 403)

    def test_cash_deposits(self):
        part = self.place(self.customer).data["parts"][0]
        dev = self.partner()
        SellerOrder.objects.filter(id=part["id"]).update(
            status="delivered", delivery_partner=dev, delivered_at=timezone.now(), cash_collected_at=timezone.now())
        amount = Decimal(part["subtotal"])
        self.login(self.admin_user())
        row = next(r for r in self.client.get("/api/admin/delivery/").data if r["partner"] == dev.id)
        self.assertEqual((row["collected"], row["in_hand"], row["delivered"]), (amount, amount, 1))
        deposit = {"partner": dev.id, "amount": str(amount + 1)}
        self.assertEqual(self.client.post("/api/admin/delivery/deposits/", deposit).status_code, 400)  # more than held
        self.assertEqual(self.client.post("/api/admin/delivery/deposits/", {**deposit, "amount": "100", "note": "cash"}).status_code, 201)
        self.assertEqual(self.client.get("/api/admin/stats/").data["cash_with_partners"], amount - 100)
        self.assertEqual(self.client.get("/api/admin/delivery/deposits/").data["count"], 1)
        self.login(dev)
        self.assertEqual(self.client.post("/api/admin/delivery/deposits/", deposit).status_code, 403)

    def test_partner_delivery_makes_zippkart_owe_the_seller(self):
        part = self.place(self.customer).data["parts"][0]  # the 400 part, commission 40
        dev = self.partner()
        SellerOrder.objects.filter(id=part["id"]).update(
            status="delivered", delivery_partner=dev, delivered_at=timezone.now(), cash_collected_at=timezone.now())
        sale = Decimal(part["subtotal"])
        commission = sale / 10
        seller = SellerOrder.objects.get(id=part["id"]).seller
        self.login(seller)
        mine = self.client.get("/api/seller/earnings/").data
        self.assertEqual((mine["partner_cash"], mine["due"]), (sale, commission - sale))  # Zippkart holds the cash
        self.login(self.admin_user())
        pay = {"seller": seller.id, "amount": "10"}
        self.assertEqual(self.client.post("/api/admin/commission/payments/", pay).status_code, 400)  # seller owes nothing
        too_much = {**pay, "direction": "to_seller", "amount": str(sale)}
        self.assertEqual(self.client.post("/api/admin/commission/payments/", too_much).status_code, 400)  # only sale - commission
        ok = {**pay, "direction": "to_seller", "amount": str(sale - commission)}
        self.assertEqual(self.client.post("/api/admin/commission/payments/", ok).status_code, 201)
        row = next(r for r in self.client.get("/api/admin/commission/").data if r["seller"] == seller.id)
        self.assertEqual((row["payouts"], row["due"]), (sale - commission, Decimal("0")))
        self.assertEqual(self.client.get("/api/admin/stats/").data["payable_to_sellers"], 0)

    def test_delivery_permissions(self):
        dev = self.partner()
        for user in (self.customer, self.sellers[0]):
            self.login(user)
            self.assertEqual(self.client.get("/api/delivery/parts/").status_code, 403)
            self.assertEqual(self.client.get("/api/delivery/summary/").status_code, 403)
        self.login(dev)
        for url in ["/api/admin/stats/", "/api/seller/orders/", "/api/orders/", "/api/cart/", "/api/admin/orders/"]:
            self.assertEqual(self.client.get(url).status_code, 403, url)


    # ---------- product photos ----------
    def phone(self, **extra):
        return {"name": "Phone", "category": Category.objects.get().id,
                "variants": [{"name": "128GB", "price": "999", "stock": 3}], **extra}

    def test_product_needs_six_photos(self):
        self.login(self.sellers[0])
        for n in (0, 1, 5):
            res = self.client.post("/api/seller/products/", self.phone(images=photos(n)), format="json")
            self.assertEqual(res.status_code, 400, n)
            self.assertIn("at least 6", str(res.data["images"]), n)
        self.assertEqual(self.client.post("/api/seller/products/", self.phone(), format="json").status_code, 400)  # none sent
        self.assertEqual(Product.objects.filter(name="Phone").count(), 0)  # nothing half-saved
        res = self.client.post("/api/seller/products/", self.phone(images=photos(6)), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(len(res.data["images"]), 6)
        self.assertEqual(res.data["image_url"], photos(6)[0])  # no cover chosen: the first photo is the cover

    def test_seller_chooses_the_cover_photo(self):
        self.login(self.sellers[0])
        res = self.client.post("/api/seller/products/", self.phone(images=photos(8), cover=photos(8)[3]), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        pid = res.data["id"]
        self.assertEqual((res.data["image_url"], res.data["images"][0]["url"], res.data["images"][0]["is_cover"]),
                         (photos(8)[3], photos(8)[3], True))
        self.assertEqual(sum(i["is_cover"] for i in res.data["images"]), 1)
        self.client.force_authenticate(None)  # customers see the same cover in lists and on the product page
        listed = next(p for p in self.client.get("/api/products/").data["results"] if p["id"] == pid)
        self.assertEqual(listed["image_url"], photos(8)[3])
        self.assertEqual(self.client.get(f"/api/products/{pid}/").data["images"][0]["url"], photos(8)[3])
        # change only the cover
        self.login(self.sellers[0])
        res = self.client.patch(f"/api/seller/products/{pid}/", {"cover": photos(8)[7]}, format="json")
        self.assertEqual((res.status_code, res.data["image_url"]), (200, photos(8)[7]))
        self.assertEqual(ProductImage.objects.filter(product_id=pid, is_cover=True).count(), 1)
        bad = self.client.patch(f"/api/seller/products/{pid}/", {"cover": "https://res.cloudinary.com/demo/other.jpg"}, format="json")
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.client.get(f"/api/seller/products/{pid}/").data["image_url"], photos(8)[7])  # unchanged

    def test_only_uploaded_photos_no_duplicates_and_a_maximum(self):
        self.login(self.sellers[0])
        evil = photos(5) + ["https://evil.example.com/tracker.jpg"]
        self.assertEqual(self.client.post("/api/seller/products/", self.phone(images=evil), format="json").status_code, 400)
        twice = photos(5) + [photos(5)[0]]
        self.assertEqual(self.client.post("/api/seller/products/", self.phone(images=twice), format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/seller/products/", self.phone(images=photos(11)), format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/seller/products/", self.phone(images=photos(10)), format="json").status_code, 201)

    def test_draft_can_have_fewer_photos_but_cannot_go_live(self):
        self.login(self.sellers[0])
        res = self.client.post("/api/seller/products/", self.phone(images=photos(2), is_active=False), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        url = f"/api/seller/products/{res.data['id']}/"
        self.assertEqual(self.client.patch(url, {"is_active": True}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"is_active": True, "images": photos(5)}, format="json").status_code, 400)
        ok = self.client.patch(url, {"is_active": True, "images": photos(6)}, format="json")
        self.assertEqual((ok.status_code, len(ok.data["images"])), (200, 6))

    def test_replacing_photos_and_other_sellers_cannot_touch_them(self):
        self.login(self.sellers[0])
        pid = self.client.post("/api/seller/products/", self.phone(images=photos(6)), format="json").data["id"]
        url = f"/api/seller/products/{pid}/"
        res = self.client.patch(url, {"images": photos(8)[2:], "cover": photos(8)[7]}, format="json")  # drops p0,p1, adds p6,p7
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(set(ProductImage.objects.filter(product_id=pid).values_list("url", flat=True)), set(photos(8)[2:]))
        self.assertEqual(res.data["image_url"], photos(8)[7])
        self.login(self.sellers[1])
        self.assertEqual(self.client.patch(url, {"images": photos(6)}, format="json").status_code, 404)
        self.assertEqual(ProductImage.objects.filter(product_id=pid).count(), 6)

    def test_cart_and_wishlist_use_the_cover_photo(self):
        product = self.variants[0].product
        for i, url in enumerate(photos(3)):
            ProductImage.objects.create(product=product, url=url, position=i, is_cover=i == 2)
        self.login(self.customer)
        self.client.post("/api/cart/", {"variant": self.variants[0].id, "quantity": 1})
        self.assertEqual(self.client.get("/api/cart/").data[0]["image_url"], photos(3)[2])
        self.client.put(f"/api/wishlist/{product.id}/")
        self.assertEqual(self.client.get("/api/wishlist/").data[0]["image_url"], photos(3)[2])


    # ---- refunds: the customer paid cash, so Zippkart owes the money back until admin records it
    def returned_part(self):
        part = self.place(self.customer).data["parts"][0]
        SellerOrder.objects.filter(id=part["id"]).update(status="delivered", delivered_at=timezone.now())
        self.login(self.customer)
        self.client.post(f"/api/orders/parts/{part['id']}/return/", {"reason": "Wrong size"})
        return part, SellerOrder.objects.get(id=part["id"]).seller

    def test_refund_created_only_when_return_is_accepted(self):
        part, seller = self.returned_part()
        self.assertFalse(Refund.objects.exists())  # only requested so far
        self.login(seller)
        self.client.post(f"/api/seller/orders/{part['id']}/status/", {"status": "return_rejected"})
        self.assertFalse(Refund.objects.exists())

    def test_cancelled_order_has_no_refund(self):
        part = self.place(self.customer).data["parts"][0]
        self.client.post(f"/api/orders/parts/{part['id']}/cancel/")
        self.assertFalse(Refund.objects.exists())  # no cash was taken

    def test_refund_flow(self):
        part, seller = self.returned_part()
        self.login(seller)
        self.assertEqual(self.client.post(f"/api/seller/orders/{part['id']}/status/", {"status": "returned"}).status_code, 200)
        refund = Refund.objects.get()
        self.assertEqual((refund.amount, refund.status), (Decimal(part["subtotal"]), "pending"))
        self.assertEqual(self.client.post(f"/api/admin/refunds/{refund.id}/pay/").status_code, 403)  # seller cannot
        self.login(self.customer)
        self.assertEqual(self.client.get("/api/admin/refunds/").status_code, 403)
        shown = [p for p in self.client.get("/api/orders/").data["results"][0]["parts"] if p["id"] == part["id"]][0]
        self.assertEqual(shown["refund"]["status"], "pending")
        admin = self.admin_user()
        self.login(admin)
        self.assertEqual(self.client.get("/api/admin/stats/").data["refunds_pending"]["n"], 1)
        row = self.client.get("/api/admin/refunds/?status=pending").data["results"][0]
        self.assertEqual((row["customer_email"], row["reason"], row["amount"]), ("c@x.com", "Wrong size", part["subtotal"]))
        self.assertEqual(self.client.get("/api/admin/refunds/?status=paid").data["count"], 0)
        res = self.client.post(f"/api/admin/refunds/{refund.id}/pay/", {"note": "UPI 123"})
        self.assertEqual((res.status_code, res.data["status"], res.data["note"]), (200, "paid", "UPI 123"))
        self.assertEqual(self.client.post(f"/api/admin/refunds/{refund.id}/pay/").status_code, 400)  # not twice
        self.assertEqual(self.client.get("/api/admin/stats/").data["refunds_pending"]["n"], 0)
        self.login(self.customer)
        shown = [p for p in self.client.get("/api/orders/").data["results"][0]["parts"] if p["id"] == part["id"]][0]
        self.assertEqual(shown["refund"]["status"], "paid")
        self.assertNotIn("note", shown["refund"])

    # ---- seller coupons: valid only on that seller's products, and that seller carries the discount
    def seller_coupon(self, i=0, **kw):
        return self.coupon(seller=self.sellers[i], code=f"SHOP{i + 1}", **kw)

    def test_seller_manages_only_own_coupons(self):
        self.login(self.sellers[0])
        body = {"code": "shop10", "kind": "percent", "value": "10", "max_discount": "50"}
        res = self.client.post("/api/seller/coupons/", body)
        self.assertEqual((res.status_code, res.data["code"], res.data["shop_name"]), (201, "SHOP10", "Shop 1"))
        self.assertEqual(Coupon.objects.get(code="SHOP10").seller, self.sellers[0])
        self.assertEqual(self.client.post("/api/seller/coupons/", body).status_code, 400)  # code already taken
        self.coupon(code="ZIPP5")
        self.assertEqual(self.client.post("/api/seller/coupons/", {**body, "code": "zipp5"}).status_code, 400)  # also not a Zippkart code
        self.assertEqual(self.client.post("/api/seller/coupons/", {**body, "code": "BIG", "value": "150"}).status_code, 400)
        self.assertEqual(self.client.get("/api/seller/coupons/").data["count"], 1)  # Zippkart's coupon is not listed
        self.login(self.sellers[1])
        self.assertEqual(self.client.get("/api/seller/coupons/").data["count"], 0)
        cid = Coupon.objects.get(code="SHOP10").id
        self.assertEqual(self.client.patch(f"/api/seller/coupons/{cid}/", {"is_active": False}).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/seller/coupons/{cid}/").status_code, 405)
        self.login(self.customer)
        self.assertEqual(self.client.get("/api/seller/coupons/").status_code, 403)
        self.login(self.sellers[0])
        self.assertEqual(self.client.patch(f"/api/seller/coupons/{cid}/", {"is_active": False}).status_code, 200)

    def test_seller_coupon_discounts_only_that_sellers_items(self):
        self.seller_coupon()  # 10% off, max 25
        self.login(self.customer)
        for v in self.variants:
            self.client.post("/api/cart/", {"variant": v.id, "quantity": 2})  # Shop 1: 200, Shop 2: 400
        res = self.client.post("/api/coupons/apply/", {"code": "shop1"})
        self.assertEqual((res.data["discount"], res.data["total"], res.data["shop_name"]), (Decimal("20.00"), Decimal("580.00"), "Shop 1"))
        order = self.place(self.customer, "SHOP1").data
        self.assertEqual(order["total"], "580.00")
        mine = SellerOrder.objects.get(seller=self.sellers[0])
        other = SellerOrder.objects.get(seller=self.sellers[1])
        self.assertEqual((mine.subtotal, mine.discount), (Decimal("180.00"), Decimal("20.00")))
        self.assertEqual((other.subtotal, other.discount, other.commission), (Decimal("400.00"), Decimal("0.00"), Decimal("40.00")))
        self.assertEqual(mine.commission, Decimal("18.00"))  # commission is on what the customer really paid

    def test_seller_coupon_needs_that_sellers_product_in_cart(self):
        self.seller_coupon(i=0)
        self.login(self.customer)
        self.customer.cart_items.all().delete()
        self.client.post("/api/cart/", {"variant": self.variants[1].id, "quantity": 1})  # only Shop 2
        res = self.client.post("/api/coupons/apply/", {"code": "SHOP1"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("Shop 1", res.data["detail"])
        address = self.customer.addresses.create(full_name="C", phone="9876543210", line="a", city="b", state="c", pincode="751001")
        self.assertEqual(self.client.post("/api/orders/", {"address": address.id, "coupon": "SHOP1"}).status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_seller_coupon_minimum_counts_only_that_sellers_items(self):
        self.seller_coupon(min_order=300)  # Shop 1 items are worth 200, the whole cart 600
        self.login(self.customer)
        for v in self.variants:
            self.client.post("/api/cart/", {"variant": v.id, "quantity": 2})
        self.assertEqual(self.client.post("/api/coupons/apply/", {"code": "SHOP1"}).status_code, 400)

    def test_seller_coupon_comes_back_when_that_sellers_part_is_cancelled(self):
        self.seller_coupon(i=0, per_user_limit=1)
        self.place(self.customer, "SHOP1")
        self.assertEqual(CouponUse.objects.count(), 1)
        other = SellerOrder.objects.get(seller=self.sellers[1])
        mine = SellerOrder.objects.get(seller=self.sellers[0])
        self.client.post(f"/api/orders/parts/{other.id}/cancel/")
        self.assertEqual(CouponUse.objects.count(), 1)  # the other shop's part has nothing to do with the coupon
        self.client.post(f"/api/orders/parts/{mine.id}/cancel/")
        self.assertEqual(CouponUse.objects.count(), 0)

    def test_admin_can_see_and_switch_off_seller_coupons(self):
        self.seller_coupon()
        admin = self.admin_user()
        self.login(admin)
        row = next(c for c in self.client.get("/api/admin/coupons/").data["results"] if c["code"] == "SHOP1")
        self.assertEqual(row["shop_name"], "Shop 1")
        self.assertEqual(self.client.patch(f"/api/admin/coupons/{row['id']}/", {"is_active": False}).status_code, 200)
        self.login(self.customer)
        self.client.post("/api/cart/", {"variant": self.variants[0].id, "quantity": 1})
        self.assertEqual(self.client.post("/api/coupons/apply/", {"code": "SHOP1"}).status_code, 400)

    # ---- shop filters and address management
    def test_product_filters(self):
        for product in Product.objects.all():  # visible products need 6 photos
            for i in range(6):
                ProductImage.objects.create(product=product, url=f"https://res.cloudinary.com/x/{product.id}{i}.png", position=i, is_cover=i == 0)
        names = lambda q: sorted(p["name"] for p in self.client.get("/api/products/" + q).data["results"])
        self.assertEqual(names(""), ["Shirt 1", "Shirt 2"])  # Rs 100 and Rs 200
        self.assertEqual(names("?min_price=150"), ["Shirt 2"])
        self.assertEqual(names("?max_price=150"), ["Shirt 1"])
        self.assertEqual(names("?min_price=100&max_price=200"), ["Shirt 1", "Shirt 2"])
        self.assertEqual(names("?min_price=abc&max_price="), ["Shirt 1", "Shirt 2"])  # mistyped numbers are ignored
        Variant.objects.filter(id=self.variants[0].id).update(stock=0)
        self.assertEqual(names("?in_stock=1"), ["Shirt 2"])
        self.assertEqual(names("?in_stock=0"), ["Shirt 1", "Shirt 2"])
        Variant.objects.filter(id=self.variants[1].id).update(is_active=False)
        self.assertEqual(names("?in_stock=1"), [])  # a switched-off option is not for sale
        Variant.objects.filter(id=self.variants[1].id).update(is_active=True)
        Review.objects.create(product=self.variants[1].product, user=self.customer, rating=5)
        self.assertEqual(names("?min_rating=4"), ["Shirt 2"])
        self.assertEqual(names("?min_rating=4&max_price=150"), [])  # filters combine
        self.assertEqual(names("?min_rating=zzz"), ["Shirt 1", "Shirt 2"])
        self.assertEqual(len(self.client.get("/api/products/?min_price=100&sort=price").data["results"]), 2)

    def test_address_edit_delete_keeps_old_orders(self):
        order = self.place(self.customer).data
        address = self.customer.addresses.get()
        res = self.client.patch(f"/api/addresses/{address.id}/", {"line": "New street 9", "pincode": "751002"})
        self.assertEqual((res.status_code, res.data["line"]), (200, "New street 9"))
        self.assertEqual(self.client.patch(f"/api/addresses/{address.id}/", {"pincode": "12"}).status_code, 400)
        seen = self.client.get("/api/orders/").data["results"][0]
        self.assertEqual(seen["shipping_address"]["line"], "a")  # an order keeps the address it was placed with
        self.assertEqual(self.client.delete(f"/api/addresses/{address.id}/").status_code, 204)
        self.assertEqual(self.client.get("/api/orders/").data["results"][0]["shipping_address"]["line"], "a")
        other = User.objects.create_user("o@x.com", "pass-Word-123", name="O")
        theirs = other.addresses.create(full_name="O", phone="9876543210", line="x", city="y", state="z", pincode="751001")
        self.assertEqual(self.client.patch(f"/api/addresses/{theirs.id}/", {"line": "hack"}).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/addresses/{theirs.id}/").status_code, 404)

    # ---------- proper-site pieces: banner, shop page, invoice, featured categories ----------
    def test_banner_public_and_admin_managed(self):
        self.assertIsNone(self.client.get("/api/banner/").data)
        admin = self.admin_user()
        self.login(admin)
        res = self.client.post("/api/admin/banners/", {"text": "Free delivery this week", "link_label": "Shop now", "link_url": "/?category=1"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        for bad in ("https://evil.com", "//evil.com"):
            self.assertEqual(self.client.post("/api/admin/banners/", {"text": "x", "link_label": "Go", "link_url": bad}).status_code, 400)
        self.assertEqual(self.client.post("/api/admin/banners/", {"text": "x", "link_url": "/a"}).status_code, 400)  # link needs a label
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/banner/").data["text"], "Free delivery this week")
        self.login(self.customer)
        self.assertEqual(self.client.post("/api/admin/banners/", {"text": "x"}).status_code, 403)
        self.login(admin)
        self.client.patch(f"/api/admin/banners/{res.data['id']}/", {"is_active": False})
        self.client.force_authenticate(None)
        self.assertIsNone(self.client.get("/api/banner/").data)

    def test_featured_categories_flag_is_admin_only(self):
        cat = Category.objects.get()
        self.assertFalse(self.client.get("/api/categories/").data[0]["is_featured"])
        self.login(self.admin_user())
        self.assertEqual(self.client.patch(f"/api/admin/categories/{cat.id}/", {"is_featured": True}).status_code, 200)
        self.client.force_authenticate(None)
        self.assertTrue(self.client.get("/api/categories/").data[0]["is_featured"])
        self.login(self.sellers[0])  # a seller cannot feature a category
        self.client.patch(f"/api/seller/categories/{cat.id}/", {"is_featured": False})
        self.assertTrue(Category.objects.get().is_featured)

    def test_shop_page_and_seller_filter(self):
        shop = self.sellers[0]
        Review.objects.create(product=shop.products.get(), user=self.customer, rating=4)
        res = self.client.get(f"/api/shops/{shop.id}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual((res.data["shop_name"], res.data["product_count"], res.data["review_count"]), ("Shop 1", 1, 1))
        self.assertEqual(res.data["avg_rating"], 4.0)
        self.assertNotIn("email", res.data)
        self.assertEqual(self.client.get(f"/api/shops/{self.customer.id}/").status_code, 404)  # not a seller
        names = [p["name"] for p in self.client.get(f"/api/products/?seller={shop.id}").data["results"]]
        self.assertEqual(names, ["Shirt 1"])
        User.objects.filter(id=shop.id).update(seller_approved=False)
        self.assertEqual(self.client.get(f"/api/shops/{shop.id}/").status_code, 404)  # unapproved shops stay hidden

    def test_seller_profile_and_gstin(self):
        self.login(self.sellers[0])
        res = self.client.patch("/api/seller/profile/", {"shop_description": "Shirts since 2020", "gstin": "21abcde1234f1z5"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["gstin"], "21ABCDE1234F1Z5")
        self.assertEqual(self.client.patch("/api/seller/profile/", {"gstin": "123"}).status_code, 400)
        self.assertEqual(self.client.patch("/api/seller/profile/", {"shop_name": ""}).status_code, 400)
        self.assertEqual(self.client.get("/api/shops/%d/" % self.sellers[0].id).data["shop_description"], "Shirts since 2020")
        self.login(self.customer)
        self.assertEqual(self.client.get("/api/seller/profile/").status_code, 403)

    def test_invoice_only_for_delivered_part_of_own_order(self):
        part = self.order().data["parts"][0]
        url = f"/api/orders/parts/{part['id']}/invoice/"
        self.assertEqual(self.client.get(url).status_code, 400)  # not delivered yet
        SellerOrder.objects.filter(id=part["id"]).update(status="delivered", delivered_at=timezone.now())
        User.objects.filter(id=SellerOrder.objects.get(id=part["id"]).seller_id).update(gstin="21ABCDE1234F1Z5")
        res = self.client.get(url)
        self.assertEqual(res.status_code, 200, res.data)
        order_id = SellerOrder.objects.get(id=part["id"]).order_id
        self.assertEqual(res.data["invoice_no"], f"ZK-{order_id}-{part['id']}")
        self.assertEqual(res.data["seller"]["gstin"], "21ABCDE1234F1Z5")
        self.assertEqual(res.data["payment"], "Cash on delivery")
        self.assertEqual(res.data["items"][0]["line_total"], res.data["items_total"])
        self.assertEqual(res.data["address"]["city"], "Bhubaneswar")
        other = User.objects.create_user("o2@x.com", "pass-Word-123", name="O")
        self.login(other)
        self.assertEqual(self.client.get(url).status_code, 404)  # someone else's bill
        self.login(self.sellers[1])
        self.assertEqual(self.client.get(url).status_code, 403)

    # ---------- product page: MRP, highlights, specs, questions, recently viewed ----------
    def product_payload(self, **extra):
        base = {"name": "Phone", "description": "d", "category": Category.objects.get().id, "is_active": False,
                "variants": [{"name": "128 GB", "price": "900", "mrp": "1000", "stock": 3}]}
        base.update(extra)
        return base

    def test_mrp_discount_highlights_and_specs(self):
        self.login(self.sellers[0])
        res = self.client.post("/api/seller/products/", self.product_payload(
            highlights=["  6.1 inch display ", "", "Two year warranty"],
            specs=[{"key": "Colour", "value": "Black"}, {"key": " ", "value": "x"}]), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["variants"][0]["discount_percent"], 10)
        self.assertEqual(res.data["highlights"], ["6.1 inch display", "Two year warranty"])
        self.assertEqual(res.data["specs"], [{"key": "Colour", "value": "Black"}])  # empty rows are dropped
        bad = self.product_payload(variants=[{"name": "x", "price": "900", "mrp": "800", "stock": 1}])
        self.assertEqual(self.client.post("/api/seller/products/", bad, format="json").status_code, 400)  # MRP below price
        self.assertEqual(self.client.post("/api/seller/products/", self.product_payload(highlights=["a"] * 9), format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/seller/products/", self.product_payload(specs=[{"key": "k", "value": "v"}] * 21), format="json").status_code, 400)
        no_mrp = self.client.post("/api/seller/products/", self.product_payload(variants=[{"name": "y", "price": "50", "stock": 1}]), format="json")
        self.assertEqual(no_mrp.data["variants"][0]["discount_percent"], 0)

    def test_product_detail_has_rating_breakdown_and_question_count(self):
        product = self.sellers[0].products.get()
        Review.objects.create(product=product, user=self.customer, rating=4)
        data = self.client.get(f"/api/products/{product.id}/").data
        self.assertEqual(data["rating_breakdown"], {"5": 0, "4": 1, "3": 0, "2": 0, "1": 0})
        self.assertEqual(data["question_count"], 0)
        self.assertNotIn("rating_breakdown", self.client.get("/api/products/").data["results"][0])  # list stays light

    def test_questions_ask_answer_and_limits(self):
        product = self.sellers[0].products.get()
        url = f"/api/products/{product.id}/questions/"
        self.assertEqual(self.client.post(url, {"text": "Is it washable?"}).status_code, 403)  # visitors cannot ask
        self.login(self.customer)
        self.assertEqual(self.client.post(url, {"text": "hi"}).status_code, 400)  # too short
        for n in range(3):
            self.assertEqual(self.client.post(url, {"text": f"Question number {n} here"}).status_code, 201)
        self.assertEqual(self.client.post(url, {"text": "One more question"}).status_code, 400)  # 3 waiting is the limit
        self.client.force_authenticate(None)
        listed = self.client.get(url).data
        self.assertEqual(listed["count"], 3)
        self.assertNotIn("email", str(listed))
        qid = listed["results"][0]["id"]
        self.login(self.sellers[1])  # another seller cannot answer
        self.assertEqual(self.client.post(f"/api/seller/questions/{qid}/answer/", {"answer": "Yes it is"}).status_code, 404)
        self.login(self.sellers[0])
        self.assertEqual(self.client.get("/api/seller/questions/").data["count"], 3)
        self.assertEqual(self.client.post(f"/api/seller/questions/{qid}/answer/", {"answer": ""}).status_code, 400)
        ok = self.client.post(f"/api/seller/questions/{qid}/answer/", {"answer": "Yes, machine washable."})
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(self.client.get("/api/seller/questions/").data["results"][-1]["id"], qid)  # answered ones go last
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url).data["results"][0]["answer"], "Yes, machine washable.")
        self.login(self.customer)  # answered question frees one place
        self.assertEqual(self.client.post(url, {"text": "Another fresh question"}).status_code, 201)

    def test_recently_viewed_ids_filter(self):
        a = self.sellers[0].products.get()
        b = self.sellers[1].products.get()
        got = {p["id"] for p in self.client.get(f"/api/products/?ids={b.id},999,abc").data["results"]}
        self.assertEqual(got, {b.id})
        self.assertNotIn(a.id, got)
