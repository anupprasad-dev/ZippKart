# Zippkart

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

## Phase 6: delivery partners
- Admin > **Delivery**: create a delivery partner (name, email, password). Partners sign in on the normal Login page and land on **My Deliveries**. Admin can block a partner. A partner cannot be created from the public register form.
- Admin > **Orders**: once a seller has confirmed an order, pick a **Delivery partner** for it. Every order needs a partner. The admin dashboard shows how many orders still **need a delivery partner**.
- The partner sees only their own orders: pick-up shop, items, customer name, phone, address and the cash to collect.
- **Cash:** cash a partner collects stays "with partner" until admin records a **deposit** (Admin > Delivery). A deposit larger than the cash held is refused.
- **Money between Zippkart and sellers:** when the seller delivers, they keep the cash and owe Zippkart the commission (as in Phase 5). When a partner delivers, Zippkart holds the cash and owes the seller the sale minus commission. Admin > **Commission** shows who owes whom and records either a payment received or a payout sent. Neither can be larger than what is owed.
- If you already ran Phase 5, copy the new files over and run `python manage.py migrate`.

## Delivery hand-over (who confirms what)
1. Seller **confirms** the order. 2. Admin **chooses a delivery partner**. (A partner can be chosen or changed only until the partner has taken the product.)
3. Partner presses **I took the product from the seller**. Only now can the seller press **Mark shipped**.
4. Partner delivers and presses **Delivered, cash collected**. Only now can the seller press **Mark delivered**. The 7 day return window starts from the partner's delivery time.
- Until each confirmation happens, the seller sees a yellow note saying who they are waiting for, and the button is hidden. The API refuses the step too.
- **No cancelling after pick-up:** once the partner has taken the product, neither the customer nor the seller can cancel the order. Returns still work after delivery.
- If a seller forgets to press **Mark delivered**, the order stays "shipped" (the partner's cash is already counted). Sellers should close their orders.
- Older orders that were already shipped or delivered by the seller keep working.

## Product photos and low-stock note
- **Photos:** every product needs at least **6 photos** (up to 10) to be visible in the shop. Sellers add many photos at once with **+ Add photos** (JPG, PNG or WEBP, up to 5 MB each) and can remove any of them.
- **Cover:** on each photo the seller taps **Make cover** to choose the photo customers see first. The cover is used on product cards, the cart and the wishlist, and the product page opens on it. If no cover is chosen, the first photo is the cover.
- A product with fewer than 6 photos can only be saved as a **draft** (untick "Visible in shop"). The seller's product list shows "Needs 6 photos (n/6)" on any product that is short.
- Only photos uploaded through the Upload button are accepted. A link typed in by hand is refused.
- **Product page:** a big photo with small thumbnails under it. Tap a thumbnail to see that photo.
- **Low stock:** customers see **"Only N left"** only when the stock is **below 5** (1 to 4). At 5 or more nothing is shown. At 0 it says "Out of stock". This appears on product cards, the product page, the cart and the wishlist. To change the limit, edit `LOW_STOCK` in `frontend/src/components/ui.jsx`. Sellers always see the exact stock in their own product list.
- **Upgrading from Phase 6:** copy the new files over and run `python manage.py migrate`. The one photo each old product already had becomes its cover automatically. Old products stay visible, but the seller must add photos up to 6 the next time they save them.

## COD refunds
- The customer pays cash at the door, so when a seller **accepts a return**, a refund record is created automatically for what the customer paid (after coupon share). Cancelled orders need no refund, because cancelling is allowed only before any cash is taken.
- Admin > **Refunds**: the **To pay** tab lists every refund with the customer, items and return reason. Give the money back (cash or UPI), then press **Mark refund paid** (add a note such as the UPI reference). A refund can be marked paid only once. The **Paid** tab keeps the history. The admin dashboard shows **Refunds to pay**.
- Customers see on **My Orders** whether the refund is on its way or paid (with the date).
- Returned orders are never part of the seller's sales or commission, so sellers are not paid for them. Cash a partner already collected stays in the partner cash record.
- **Upgrading:** copy the files over and run `python manage.py migrate`. Returns accepted earlier get a pending refund automatically.

## Seller coupons
- Seller > **Coupons**: a seller makes coupons (percent or flat, max discount, minimum order, total uses, uses per customer, expiry). Same form as the admin's. The code is saved in capitals and must be new: it cannot match any other seller's or Zippkart's code. Coupons cannot be deleted, only turned off.
- A seller's coupon works **only on that seller's products** in the cart. Other shops' items in the same cart pay full price. The minimum order counts only that seller's items. If the cart has none of that seller's products, the customer sees "This coupon works only on products from <shop>".
- **The seller carries the whole discount**: their part of the order is lower by the discount, and Zippkart's commission is charged on what the customer really paid for that part. Other sellers in the order are not affected.
- If the customer cancels that seller's part, the coupon use is given back (the customer can use it again). Cancelling another shop's part does not.
- Admin > **Coupons** shows every coupon with a label (Zippkart or the shop name) and can turn any of them off. Zippkart's own coupons still work on the whole cart and are shared between sellers as before.
- **Upgrading:** copy the files over and run `python manage.py migrate` (migration `0010`). Old coupons stay Zippkart coupons.

## Design
- **Look:** Zipp violet with a marigold price tag. Headlines use *Bricolage Grotesque*, text uses *Figtree* (both installed with npm, no internet font link needed). Colours and greys are set once in `frontend/src/index.css`, so one edit changes the whole site.
- **Shop** (customers and visitors): white header with search, wishlist, orders and cart, a category row, a hero made from the newest products, product cards with the price on a marigold tag, a clean product page, and a footer.
- **Dashboards** (seller, admin, delivery partner): a left menu on a computer, a scrolling tab row on a phone. The admin dashboard groups numbers into To do, Money and Marketplace, and the To do tiles link to the page where the work is.
- Login and Register share one split-screen page. After logout from a dashboard you land on the Login page.
- **Upgrading:** run `npm install` in `frontend` once (two new font packages).

## Shop polish
- **Filters** on the home page (left side on a computer, a Filters button on a phone): price range, rating (4 stars and up, 3 stars and up), and "show only products in stock". They work together with search, category and sorting. They are saved in the page address, so a filtered list can be reloaded or shared. A mistyped number is ignored. In the API: `/api/products/?min_price=500&max_price=1500&min_rating=4&in_stock=1`.
- **Order tracking:** every part of an order shows its steps (Placed, Confirmed, Shipped, Delivered) with the date placed, the partner's name, and the delivery date. Return steps appear after Delivered. A cancelled order says so. Customers, sellers and the admin see the same line.
- **Addresses:** at checkout a customer can **Edit** or **Delete** a saved address. Orders already placed keep the address they were placed with.
- **Loading and empty screens:** product lists and other pages show grey placeholders while loading. Empty lists say what to do next (for example "Start shopping" or "Clear search and filters").
- **Dashboards:** buttons no longer wrap, amount boxes are wider, and the order line is the one place that shows who has the product.

## Proper-site pieces
- **Info pages**: About, Help and contact, Returns and refunds, Terms, Privacy (footer links). Edit your contact details in `frontend/src/lib/site.js`.
- **404 page** for unknown links.
- **Invoice**: after delivery, My Orders shows View invoice for each seller's part. It prints or saves as PDF (`GET /api/orders/parts/<id>/invoice/`, only the owner).
- **Shop page** `/shop/<id>`: shop name, about, rating, all products. Linked from "by shop" on every card and from the product page.
- **Seller shop profile** (`/seller/shop`): shop name, about text, optional GSTIN (validated, printed on invoices).
- **Home banner** (admin, Banner): the newest active banner shows as a closable strip. Links must stay inside the site.
- **Featured categories**: tick "Show on home page" on admin Categories to get tiles on the home page.
- **SEO basics**: page titles and descriptions per page (`useTitle`). This is a single-page app, so link previews on WhatsApp or Facebook show the general site card, not each product. Per-product previews need server-side rendering, which is a later upgrade.

## Production safety
See `DEPLOY.md` for the full guide. In short: with `DEBUG=False` the backend refuses weak secrets or open hosts, forces https, sets secure cookies and HSTS, limits CORS to your frontend, rate-limits requests, serves `/api/health/`, and uses gunicorn and whitenoise (`Procfile`). Optional Sentry through `SENTRY_DSN`. Env examples: `backend/.env.example`, `frontend/.env.example`.

## UI polish round 2
- Product page: "More from this shop" and "You may also like" rows, sticky Add to cart bar on phones, "View cart" link after adding.
- Cart and checkout: step indicator, line totals, continue shopping, items listed in the order summary.
- Seller products: Live / Hidden / Not live (needs photos) badge and clear stock warnings.
- Home: coloured featured-category tiles.

## Product page (full)
- **Price**: selling price, optional MRP struck through and "% off" (also on product cards). Sellers set MRP per variant; it can never be lower than the price.
- **Options**: each variant shows its own price and "Out of stock" / "N left".
- **Delivery**: pincode box with a usual-time estimate (`SITE.deliveryDays` in `frontend/src/lib/site.js`). It is only a guide; the site does not check which pincodes are served.
- **Seller card**: shop rating, product count, link to the shop.
- **Key features and Specifications**: filled in by the seller on the product form (up to 8 features, 20 spec rows).
- **Ratings summary** with a 5 to 1 star breakdown, then reviews.
- **Questions and answers**: customers ask, the seller answers from Seller, Questions. Max 3 unanswered questions per customer per product.
- **More from this shop, You may also like, Recently viewed** (the last one is kept in the browser only).

## Free hosting setup
Neon (database) + Render (backend) + Netlify (frontend) + Cloudinary (photos) + UptimeRobot (keeps the free Render server awake). Step by step in `DEPLOY.md`; `render.yaml` and `frontend/netlify.toml` are included. The site keeps recent shop data on the visitor's device and wakes the server as soon as it opens, so pages show up fast.

## Later phases
All planned features are built. Deployment is the last step.
