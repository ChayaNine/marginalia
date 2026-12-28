# Deploying Margidoc on a VPS (Hostinger, PM2, Nginx)

Margidoc.com runs on Vercel, where a durable managed PostgreSQL database is
required. The local/VPS procedure below remains available for standalone
installations; do not use the SQLite migration on Vercel.

## Vercel + Supabase (production)

1. Create a dedicated Supabase project, separate from other products. Apply
   `prisma/postgres/001_initial.sql` once. It creates the server-only
   `margidoc` schema, foreign keys, indexes and row-level security. It does
   not expose application tables to Supabase's public REST API.
2. Prefer the least-privilege manual connection: apply
   `prisma/postgres/002_app_roles.sql` once. Provision a strong unique password
   for `margidoc_app` and enable its LOGIN as a separate credential operation.
   Configure the Supabase transaction pooler URI (custom role plus project
   reference, port 6543, TLS certificate validation using the bundled official
   Supabase Root 2021 CA) as a **Production-only
   Secret** named `POSTGRES_PRISMA_URL` in Vercel. Never put credentials in
   GitHub, migrations, or a `NEXT_PUBLIC_*` variable. The runtime role has data
   access only in the private application schema; it cannot read unowned
   legacy documents. For a health-only review build, provision a separate
   password and LOGIN for `margidoc_preview` and scope its URI to the review
   branch only. It cannot read existing records or write data. Use an isolated
   database for authenticated preview testing.
   Alternatively, connect via the official Vercel/Supabase integration if
   access to the corresponding organization is authorized.
3. Deploy the reviewed Git branch. `npm ci` generates both Prisma clients.
   Vercel refuses a local SQLite URL; server functions share durable Postgres.
4. Verify `/api/health`, signup/login, demo, private document upload, and
   chat on the deployed site. The default Vercel payload cap limits uploads
   to 4 MB (higher limits need a direct-to-object-storage flow).
5. Keep Stripe disabled unless its live or test keys and webhook are
   deliberately configured. Keep OAuth / database credentials server-only.

Existing SQLite records are NOT automatically copied into Postgres. If a real
SQLite backup exists, export/import it only after confirming its provenance and
ownership. Never assign old unowned documents to a new public registration.

## Standalone VPS with SQLite

## First deploy

```bash
# on the server, as your deploy user
git clone <repo> ~/margidoc && cd ~/margidoc
npm ci
cp .env.example .env && nano .env      # see "Environment" below
npm run db:push                         # creates the SQLite file
npm run build
mkdir -p logs
pm2 start deploy/ecosystem.config.cjs
pm2 save && pm2 startup                 # restart on reboot

sudo cp deploy/nginx.conf /etc/nginx/sites-available/margidoc
sudo ln -s /etc/nginx/sites-available/margidoc /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d margidoc.com -d www.margidoc.com
```

## Updating an existing server (including v2 → accounts)

```bash
cd ~/margidoc
git pull --ff-only
npm ci
npm run db:upgrade-v3                    # read-only preflight: requires existing v2 DB
pm2 stop margidoc
npm run db:upgrade-v3 -- --apply         # transactional SQL + verified private backup
npm run build
pm2 start margidoc
```

Run the commands in order, stopping if any command fails. Check the database path
printed by preflight matches the running site's `DATABASE_URL`. The upgrade refuses
missing or partially upgraded databases; it never silently creates a new empty DB.
The SQLite backup is saved alongside the database in a private `.backups` directory.
If the app is already on v3, the script reports that no migration is needed.

The v2 → v3 schema change adds tables and two columns and replaces the document
unique index with a per-account index. Existing records stay private and unowned; no public signup can claim them. After creating and verifying your own account, run `npm run claim:legacy -- --user you@example.com` on the VPS for a dry run. Only if all legacy records belong to that account, repeat with `--apply`. Otherwise leave them unowned until ownership can be verified.

## Environment

The minimum for production:

```ini
DATABASE_URL="file:./dev.db"
OPENAI_API_KEY="sk-…"
APP_URL="https://margidoc.com"
```

- **HTTPS matters for sign-in.** Session cookies are `Secure` in production. If the site is still on plain HTTP, browsers drop the cookie and sign-in silently fails; set `COOKIE_SECURE="false"` only until certbot is done.
- **Billing.** Without Stripe keys, production hides upgrades ("Upgrades aren't switched on"). To take payments (test mode first):
  1. In the Stripe dashboard (test mode), create a product "Margidoc Pro" with a monthly price; copy its `price_…` id → `STRIPE_PRICE_PRO`.
  2. Copy the secret key `sk_test_…` → `STRIPE_SECRET_KEY`.
  3. Add a webhook endpoint `https://margidoc.com/api/billing/webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`; copy its signing secret → `STRIPE_WEBHOOK_SECRET`.
  4. Turn on the customer portal (Settings → Billing → Customer portal) so "Manage subscription" works.
  5. `pm2 restart margidoc`, then upgrade with Stripe's test card `4242 4242 4242 4242`.
     Locally, `stripe listen --forward-to localhost:3000/api/billing/webhook` forwards events.
- **Limits** (`PLAN_*`) and **model prices** for the cost estimates (`MODEL_PRICES_JSON`) are optional; see `.env.example`.

## Operations

- `pm2 logs margidoc` — app logs (unhandled errors are logged with a stack; users see a generic message).
- `curl https://margidoc.com/api/health` — provider, database and billing mode, for an uptime monitor.
- Backups: copy `dev.db` (e.g. a nightly cron with `sqlite3 dev.db ".backup backup-$(date +%F).db"`). Uploaded originals live inside the database, so that one file is everything.
- Keep exactly one instance: SQLite has one writer and the rate limiter is in memory. Moving to Postgres (the schema is Postgres-ready apart from the provider line) is the step before running several.
