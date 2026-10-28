# Safe upgrade (keep all existing data)

This release only **adds** columns/tables. It does **not** delete trips, clients, staff, or payments.

## Railway project settings (important)

GitHub repo: `GhulamAlichaudhry/pgt-erp-final`  
App code lives under the nested folder: **`pgt-erp-final/`**  
(e.g. `https://github.com/GhulamAlichaudhry/pgt-erp-final/tree/main/pgt-erp-final`)

In Railway → service → **Settings**:
- **Source repo:** `GhulamAlichaudhry/pgt-erp-final`
- **Branch:** `main`
- **Root Directory:** `pgt-erp-final` ← required (so `package.json` / `railway.json` are found)
- Keep the same `DATABASE_URL` (do not create a new DB)

## Never do
- Settings → Danger Zone → **Full Application Reset**
- Drop / recreate the Railway Postgres database
- Point `DATABASE_URL` at a new empty database

## Steps

1. **Backup** (old app still running): Settings → Backup → download JSON + Excel.  
   Optional: `pg_dump $DATABASE_URL > backup_before_upgrade.sql`

2. **Deploy** this `main` branch to Railway (same project, same `DATABASE_URL`).  
   Railway start command runs `node prisma/prepare.js`, then `npx prisma db push`, then `node server.js`. Do not add `--accept-data-loss`. There is no seed on start.

3. **Schema sync** happens automatically on start (`db push`). It only adds:
- `trips.driverId`, `trips.driverName`, `trips.driverPhone` (nullable)
- table `payroll_lines`

4. **Optional:** Login as Super Admin → Settings → Danger Zone → **Recompute All Profits & Balances**  
   (Do **not** use Full Application Reset.)

5. **Check:** Log Book, Clients, Vendors, Staff Emp IDs still present.

## Env vars (Railway)

Set these **before** deploying a build that refuses default secrets. The process exits on boot if they are missing.

- `DATABASE_URL` — existing Postgres (do not change, do not create a new database)
- `JWT_SECRET` — random hex, at least 32 characters, different from the refresh secret
- `JWT_REFRESH_SECRET` — a second random hex, at least 32 characters
- `NODE_ENV=production`
- `CORS_ORIGIN` — public URL of the app if it is not the Railway host (the Railway host is allowed automatically). Do not set `*`
- `ALLOW_DATA_RESET` — leave **unset**. `true` arms the full data wipe

Do not run `node prisma/seed.js` against this database. Seed skips when users exist, and it must not be used to rotate live passwords.
