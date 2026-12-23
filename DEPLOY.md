# Deploying Zippkart

You will put three things online: the **database** (PostgreSQL), the **backend** (Django API) and the **frontend** (React). Images go to **Cloudinary**.
Any host works. This guide uses Render (backend + database) and Vercel (frontend) because both have free plans.
Nothing here is done for you. Follow the steps in order and keep the values you create, you need them again later.

## 0. Before you start
- Push the project to GitHub (`backend/` and `frontend/` in one repo is fine).
- Make a free account on: Render, Vercel, Cloudinary.
- Edit `frontend/src/lib/site.js`: put your real support email, phone and address. These show on Help, Terms, Privacy and invoices.

## 1. Cloudinary (product photos)
1. In the Cloudinary dashboard copy the **API environment variable**. It looks like `cloudinary://123456:abcDEF@yourcloudname`.
2. Keep it. It becomes `CLOUDINARY_URL` below.

## 2. Database
Render: New, PostgreSQL, free plan. Copy the **Internal Database URL** (use the External one if your backend is on another host).
It becomes `DATABASE_URL`.
Free databases can expire. Before real customers use the site, take a paid plan or a host with automatic backups (see "Backups").

## 3. Backend on Render
New, Web Service, connect your GitHub repo, then:

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build command | `pip install -r requirements.txt && python manage.py collectstatic --noinput` |
| Start command | `python manage.py migrate --noinput && gunicorn config.wsgi --bind 0.0.0.0:$PORT --workers 3 --timeout 60` |
| Health check path | `/api/health/` |

Environment variables:

| Name | Value |
|---|---|
| `SECRET_KEY` | A random 50+ character string. Make one: `python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"` |
| `DEBUG` | `False` |
| `ALLOWED_HOSTS` | Your backend domain only, like `zippkart-api.onrender.com` (no `https://`) |
| `CORS_ORIGINS` | Your frontend address, like `https://zippkart.vercel.app` (no slash at the end) |
| `CSRF_TRUSTED_ORIGINS` | `https://zippkart-api.onrender.com` |
| `DATABASE_URL` | From step 2 |
| `CLOUDINARY_URL` | From step 1 |
| `SENTRY_DSN` | Optional, from sentry.io. You get an alert when something breaks. |

The app refuses to start if `SECRET_KEY` is weak or `ALLOWED_HOSTS` is empty or `*`. That is on purpose: read the error in the Render logs and fix the value.

When it is live, open `https://YOUR-BACKEND/api/health/`. You should see `{"status":"ok"}`.

## 4. First admin account
In the Render service, open **Shell** and run:

```
python manage.py createsuperuser
python manage.py shell -c "from accounts.models import User; User.objects.filter(email='YOU@EXAMPLE.COM').update(role='admin')"
python manage.py seed   # adds the 8 starter categories (no demo users or products)
```
 Log in on the site with that email to reach the admin dashboard.

## 5. Frontend on Vercel
New Project, same repo, then:

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Framework | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variable `VITE_API_URL` | `https://zippkart-api.onrender.com/api` |

Because this is a single-page app, add a rewrite so refreshing `/orders` or `/product/5` does not give a 404.
Create `frontend/vercel.json` (already included in this project):
```
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```
On Netlify use a file `frontend/public/_redirects` with: `/*  /index.html  200` (also included).

After the first deploy, copy the Vercel address into `CORS_ORIGINS` on the backend and redeploy the backend.

## 6. Your own domain (optional)
- Buy a domain, add it in Vercel (frontend) and as a custom domain on Render (backend, for example `api.yourdomain.com`).
- Then update: `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` (backend domain) and `CORS_ORIGINS` (frontend domain), and `VITE_API_URL` on Vercel. Redeploy both.

## 7. Check the live site (10 minutes)
1. `/api/health/` shows ok.
2. Register a customer, a seller and a delivery partner (approve them from the admin pages).
3. Seller adds a product with 6 photos. Confirm the photo address starts with `res.cloudinary.com`.
4. Place a COD order, then run it through confirm, pickup, ship, deliver. Open the invoice.
5. Open `/django-admin/` and check it has styling.
6. Refresh a deep page like `/orders`. It must not give a 404.

## Security already built in
When `DEBUG=False` the backend: redirects http to https, sets HSTS, secure cookies, no-sniff and no-framing headers, allows only your frontend in CORS, limits requests (300/min visitors, 600/min users, 20/min on login, 30/min on coupon checks), limits uploads to 5 MB real images, and serves a health check. `python manage.py check --deploy` shows no warnings.
Things only you can do: keep `.env` out of Git, use a strong admin password, and never set `DEBUG=True` on the live site.

## Backups
Your orders live in PostgreSQL. Use a database plan with daily backups, and now and then run:
```
pg_dump "$DATABASE_URL" -Fc -f zippkart-backup.dump
```
To restore: `pg_restore --clean --no-owner -d "$DATABASE_URL" zippkart-backup.dump`.
Photos are safe in Cloudinary.

## Updating the live site later
Push to GitHub. Render and Vercel rebuild by themselves. Migrations run on start.
