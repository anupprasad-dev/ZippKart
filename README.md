# Zippkart (Phase 5)

Multi-seller ecommerce: React + Tailwind (frontend), Django REST + PostgreSQL (backend), Cloudinary (images), COD only.

## 1. Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows   (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env         # Mac/Linux: cp .env.example .env   -> then edit .env
```

In `.env`: set `SECRET_KEY`, `DB_PASSWORD`, and `CLOUDINARY_URL` (from your Cloudinary dashboard,
looks like `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`). If `CLOUDINARY_URL` is empty, images are
saved in the local `media/` folder (works only while `DEBUG=True`).

Create the PostgreSQL database once (pgAdmin or `psql`): `CREATE DATABASE zippkart;`

```bash
python manage.py migrate
python manage.py seed                # starter categories
python manage.py createsuperuser     # this becomes your ADMIN login (email + password)
python manage.py runserver           # http://localhost:8000
python manage.py test                # optional: run tests
```

## 2. Frontend

```bash
cd frontend
npm install
copy .env.example .env               # Mac/Linux: cp
npm run dev                          # http://localhost:5173
```

## 3. How to use

1. Open the site, click Login > Create account. Choose **Seller** (needs a shop name) or **Customer**.
2. Login as admin (the superuser) > **Users** > **Approve** the seller. Sellers cannot sell until approved.
3. Seller: **My Products > Add product** (image upload, variants such as size/colour with their own price and stock).
4. Customer: browse, search, filter, add to cart, checkout with an address, Cash on Delivery.
5. One order with products from 2 sellers is split; each seller confirms / ships / delivers only their own part.
6. Admin: dashboard, approve or block sellers, categories, hide products, view all orders.
   Django's own panel is at `/django-admin/`.

## Phase 2: cancel and return
- Customer can **cancel** an order part while it is *placed* or *confirmed*. Stock comes back automatically.
- After *delivered*, customer can **request a return** with a reason, within 7 days (`RETURN_DAYS` in `store/models.py`).
- Seller sees the reason and clicks **Accept return** (stock comes back) or **Reject return**.
- If you already ran Phase 1, just run `python manage.py migrate` again (adds 2 fields).

## Phase 3: wishlist and reviews
- Customers tap the heart on a product card or product page to save it. All saved items are under **Wishlist** in the menu. Logged-out visitors are sent to login.
- **Reviews:** only a customer whose order of that product is *delivered* can rate (1 to 5 stars) and comment. One review per product per customer; submitting again edits it.
- Product cards show the average rating. Sort by **Top rated** on the home page.
- Admin: **Reviews** page to delete abusive reviews.
- If you already ran Phase 2, copy the new files over and run `python manage.py migrate` (adds 2 tables).

## Phase 4: coupons
- Admin: **Coupons** page. Percent (with optional max discount) or flat amount; minimum order; total uses; uses per customer; expiry. Coupons cannot be deleted, only turned off, so history stays.
- Customer: type the code at checkout, press Apply, see the new total. The server checks the coupon again when the order is placed.
- The discount is shared between sellers in proportion to what each sells, so each seller's "Collect (COD)" is exactly what the customer pays for their items.
- If a whole order is cancelled, the coupon use is given back. A return after delivery does not give it back.
- Coupon code guessing is limited to 30 tries a minute per user.
- If you already ran Phase 3, copy the new files over and run `python manage.py migrate`.

## Phase 5: seller commission
- Admin sets a **commission %** per category (Categories page; default 10%). A change applies to new orders only, because the rate is saved on every order item.
- Commission is charged on the price **after** any coupon discount, and only on **delivered** orders. Cancelled and returned orders carry none.
- Customers pay sellers cash on delivery, so sellers owe Zippkart the commission. Admin > **Commission** shows sales, commission, paid and due for each seller; admin records each payment received. A payment larger than the amount due is refused. Payments cannot be deleted (a mistake can be fixed in `/django-admin/`).
- Seller > **Earnings** shows delivered sales, commission, their own earnings and what they still owe. Sellers also see the commission % when adding a product. Customers never see commission.
- If you already ran Phase 4, copy the new files over and run `python manage.py migrate`. Old orders get commission 0 (they were placed before commission existed).

## Later phases (not built yet)
Delivery boy panel, seller-made coupons.

## Before going live
Set `DEBUG=False`, a strong `SECRET_KEY`, real `ALLOWED_HOSTS` and `CORS_ORIGINS`, serve Django with gunicorn
behind HTTPS, and build the frontend with `npm run build` (set `VITE_API_URL` first).
