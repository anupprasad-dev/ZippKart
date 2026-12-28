# Zippkart

A multi-seller ecommerce site in the style of Flipkart. Customers buy from many independent shops in one cart and pay cash on delivery. Sellers manage their own products and orders, delivery partners hand over the parcels, and an admin runs the marketplace.

**Stack:** React 19, Vite and Tailwind CSS 4 on the frontend. Django 5 with Django REST Framework and PostgreSQL on the backend. Images are stored on Cloudinary. JWT login. Payment is cash on delivery only.

## Features

**Customers**
- Search, category browsing, filters (price, rating, in stock) and sorting
- Product pages with a photo gallery, size or colour variants, reviews, questions to the seller and a delivery estimate by pincode
- Cart, address book and checkout with coupons
- One order can contain items from several shops; each shop's part is tracked on its own
- Order tracking with a full history, cancel before pick-up, return within 7 days, refund status, printable invoice
- Wishlist, account page (profile, addresses, password, my reviews), in-app notifications that arrive without a refresh

**Sellers**
- Shop profile, products with variants, at least 6 photos per live product and a cover photo
- Order handling: confirm, ship and deliver, with each step confirmed by the delivery partner
- Own coupons, earnings and the commission owed to the marketplace

**Delivery partners**
- See only their own pick-ups and deliveries, with the cash to collect

**Admin**
- Approve or block sellers, manage categories (with commission), products, reviews and users
- Assign delivery partners, record cash deposits, seller payments and customer refunds
- Marketplace coupons and a home page banner

## Running it locally

You need Python 3.12+, Node 20+ and PostgreSQL.

```bash
# backend
cd backend
python -m venv venv
source venv/bin/activate            # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                # then fill in SECRET_KEY and the database values
python manage.py migrate
python manage.py seed               # starter categories
python manage.py createsuperuser    # this account is the admin
python manage.py runserver          # http://localhost:8000
```

```bash
# frontend
cd frontend
npm install
cp .env.example .env
npm run dev                         # http://localhost:5173
```

If `CLOUDINARY_URL` is empty and `DEBUG=True`, uploaded images are saved in `backend/media/`.

Run the tests with `python manage.py test` from the backend folder.

## How an order moves

1. The customer places an order. It is split into one part per seller.
2. The seller confirms their part.
3. The admin assigns a delivery partner.
4. The partner picks the parcel up, then the seller can mark it shipped.
5. The partner delivers and collects the cash, then the seller can mark it delivered. The 7 day return window starts here.

A part can be cancelled by the customer or the seller until the partner has taken the parcel. After delivery the customer can request a return; if the seller accepts it, a refund is created for the admin to pay back.

## Money

- A coupon discount is shared between sellers in proportion to what each one sells. A seller's own coupon applies only to that seller's products and the seller carries the whole discount.
- Commission is set per category and saved on every order item, so changing it affects new orders only. It is charged on the price after discounts and only on delivered orders.
- When a seller delivers, they keep the cash and owe the commission. When a partner delivers, the marketplace holds the cash and owes the seller the sale minus commission. The admin Commission page shows who owes whom.

## Project layout

```
backend/
  config/       settings, root urls, wsgi
  accounts/     user model, login, registration, profile
  store/        models, API views, serializers, business rules (services.py), tests
frontend/
  src/pages/        one file per screen group (Home, ProductPage, Cart, Seller, Admin, ...)
  src/components/   header and footer, product card, filters, notifications, icons
  src/lib/          site details (site.js) and small visual effects
  src/index.css     colours, fonts and shared button/input styles
```

## Changing things

- **Colours and fonts:** `@theme` block in `frontend/src/index.css`.
- **Shop name, support contact, delivery estimate:** `frontend/src/lib/site.js`.
- **Low stock note:** shown below `LOW_STOCK` (5) in `frontend/src/components/ui.jsx`.

## Deploying

See [DEPLOY.md](DEPLOY.md) for the Neon, Render and Netlify setup.
