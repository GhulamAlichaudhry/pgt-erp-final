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
   Railway start command runs `npx prisma db push` then `node server.js` — **no seed wipe**.

3. **Schema sync** happens automatically on start (`db push`). It only adds:
- `trips.driverId`, `trips.driverName`, `trips.driverPhone` (nullable)
- table `payroll_lines`

4. **Optional:** Login as Super Admin → Settings → Danger Zone → **Recompute All Profits & Balances**  
   (Do **not** use Full Application Reset.)

5. **Check:** Log Book, Clients, Vendors, Staff Emp IDs still present.

## Env vars (Railway)
- `DATABASE_URL` — existing Postgres (do not change)
- `JWT_SECRET` / `JWT_REFRESH_SECRET`
- `CORS_ORIGIN` — your frontend URL
- `NODE_ENV=production`
