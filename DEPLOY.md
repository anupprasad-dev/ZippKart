# Deploying Zippkart (free): Neon + Render + Netlify + Cloudinary

| Part | Where | Cost |
|---|---|---|
| Database (PostgreSQL) | **Neon** | Free |
| Backend (Django API) | **Render** | Free, but it sleeps when idle (step 6 fixes this) |
| Frontend (React) | **Netlify** | Free |
| Product photos | **Cloudinary** | Free |
| Keep-awake ping | **UptimeRobot** | Free |

Nothing here is done for you: you create the accounts and paste the values. Do the steps in order and keep each value you create, you need them again later.
Free plans change. If a screen looks different from what is written here, follow the same idea with the new names.

## 0. Before you start
- Push the project to GitHub (`backend/` and `frontend/` in one repo).
- Edit `frontend/src/lib/site.js` and put your real support email, phone and address.

## 1. Cloudinary (product photos)
Copy the **API environment variable** from the dashboard. It looks like `cloudinary://123456:abcDEF@yourcloudname`. It becomes `CLOUDINARY_URL`.

## 2. Neon (database)
1. neon.tech, create a project, choose a region near India if offered (Singapore is closest).
2. Copy the **connection string**. It looks like `postgresql://user:password@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.
   It becomes `DATABASE_URL`. Use it exactly as shown.
3. Neon also pauses when idle and wakes in about a second. That is normal.

## 3. Render (backend)
New, **Web Service**, connect the GitHub repo (or use New, Blueprint, which reads `render.yaml` and asks you for the secret values).

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Runtime | Python 3 |
| Build command | `pip install -r requirements.txt && python manage.py collectstatic --noinput` |
| Start command | `python manage.py migrate --noinput && gunicorn config.wsgi --bind 0.0.0.0:$PORT --workers 2 --timeout 60` |
| Health check path | `/api/health/` |
| Instance type | Free |

Environment variables:

| Name | Value |
|---|---|
| `SECRET_KEY` | A random 50+ character string. Make one: `python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"` |
| `DEBUG` | `False` |
| `ALLOWED_HOSTS` | Your Render address only, like `zippkart-api.onrender.com` (no `https://`, no `*`) |
| `CORS_ORIGINS` | Your Netlify address, like `https://zippkart.netlify.app` (no slash at the end). Put a temporary value now and fix it in step 5. |
| `CSRF_TRUSTED_ORIGINS` | `https://zippkart-api.onrender.com` |
| `DATABASE_URL` | From step 2 |
| `CLOUDINARY_URL` | From step 1 |
| `SENTRY_DSN` | Optional |

The app refuses to start if `SECRET_KEY` is weak or `ALLOWED_HOSTS` is empty or `*`. That is on purpose: read the error in the Render logs and fix the value.
When it is live, open `https://YOUR-BACKEND/api/health/`. You should see `{"status":"ok"}`. The first open after sleep can take up to a minute.

## 4. First admin account
Render's free plan has no Shell. Do it from your own computer instead, pointing at Neon:
```
cd backend
pip install -r requirements.txt
set DATABASE_URL=postgresql://...your Neon string...     (Windows: set, Mac/Linux: export)
set SECRET_KEY=any-long-random-string-for-this-one-command
set DEBUG=True
python manage.py migrate
python manage.py seed            # the 8 starter categories
python manage.py createsuperuser
python manage.py shell -c "from accounts.models import User; User.objects.filter(email='YOU@EXAMPLE.COM').update(role='admin')"
```
This writes straight to your live database. Close the window afterwards so the secret is not kept in your terminal.
Log in on the site with that email to reach the admin pages.

## 5. Netlify (frontend)
Add new site, Import from GitHub, then:

| Setting | Value |
|---|---|
| Base directory | `frontend` |
| Build command | `npm run build` |
| Publish directory | `frontend/dist` |
| Environment variable `VITE_API_URL` | `https://zippkart-api.onrender.com/api` (ends with `/api`) |

`frontend/netlify.toml` already makes refreshing deep links like `/orders` work.
After the first deploy copy your Netlify address, put it in `CORS_ORIGINS` on Render and let Render redeploy.
You can rename the site under Site settings, Change site name (for example `zippkart` gives `zippkart.netlify.app`).

## 6. Stop the free server from sleeping (UptimeRobot)
Render's free server sleeps after 15 minutes without visitors and takes up to a minute to wake. A monitor that opens your health page every 5 minutes keeps it awake.
1. uptimerobot.com, free account, **Add New Monitor**.
2. Type: HTTP(s). URL: `https://zippkart-api.onrender.com/api/health/`. Interval: 5 minutes.
3. Done. It also emails you when the site is down.

Render's free plan has about 750 hours a month, enough for one service all month. If you later add a second Render service, they share those hours.
This is a workaround for a portfolio or demo. When real customers depend on the site, move the Render service to a paid plan (about $7 a month).
If the server does sleep anyway, the site starts waking it the moment a visitor opens it and shows saved shop data meanwhile.

## 7. Your own domain (optional)
Add it in Netlify (frontend) and Render (backend, like `api.yourdomain.com`). Then update `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `CORS_ORIGINS` and `VITE_API_URL`, and redeploy both.

## 8. Check the live site (10 minutes)
1. `/api/health/` shows ok.
2. Register a customer, a seller and a delivery partner (approve them from the admin pages).
3. Seller adds a product with 6 photos. The photo address should start with `res.cloudinary.com`.
4. Place a COD order and run it through confirm, pickup, ship, deliver. Open the invoice.
5. Open `/django-admin/`. It must have styling.
6. Refresh a deep page like `/orders`. It must not give a 404.
7. Wait 20 minutes without opening the site, then open it. With UptimeRobot it should still load fast.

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
Push to GitHub. Render and Netlify rebuild by themselves. Migrations run on start.

## After deploy: share-preview image

In `frontend/index.html` the `og:image` and `twitter:image` tags use `/og-image.png`. Social sites (WhatsApp, LinkedIn, X) need the full address, so change both to
`https://YOUR-SITE.netlify.app/og-image.png`, then push. Same for `og:url` if present.

## Keeping the server awake (no "waking up" wait)

Render's free plan puts the backend to sleep after 15 minutes without a visitor. The next visitor then waits about a minute.
The site no longer shows a message about this. Instead, keep the server awake with ONE of these (both are free):

1. **UptimeRobot** (best): New monitor, type HTTP(s), URL `https://YOUR-BACKEND.onrender.com/api/health/`, interval 5 minutes.
2. **GitHub Actions**: already in this repo (`.github/workflows/keep-awake.yml`). In your GitHub repo go to
   Settings > Secrets and variables > Actions > Variables > New repository variable, name `BACKEND_URL`,
   value `https://YOUR-BACKEND.onrender.com`. It pings every 10 minutes. (GitHub can run it a few minutes late, so UptimeRobot is steadier.)

Render gives 750 free hours a month, which is enough for one service awake all month.
