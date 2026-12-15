from rest_framework.test import APITestCase

from accounts.models import User

from .models import Category, Order, Product, Variant


class FlowTests(APITestCase):
    def setUp(self):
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
        body = {"name": "Phone", "category": Category.objects.get().id,
                "variants": [{"name": "128GB", "price": "999", "stock": 3}]}
        res = self.client.post("/api/seller/products/", body, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        # another seller's variant id must not be hijacked
        body["variants"] = [{"id": self.variants[1].id, "name": "x", "price": "1", "stock": 1}]
        self.client.patch(f"/api/seller/products/{res.data['id']}/", body, format="json")
        self.variants[1].refresh_from_db()
        self.assertEqual(self.variants[1].name, "M")
        self.assertEqual(self.client.get("/api/products/?sort=price&search=shirt").data["count"], 2)
