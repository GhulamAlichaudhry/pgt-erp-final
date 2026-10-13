# Safe upgrade (keep all existing data)

This release only **adds** columns/tables. It does **not** delete trips, clients, staff, or payments.

## Never do
- Settings → Danger Zone → **Full Application Reset**
- Drop / recreate the Railway Postgres database
- Point `DATABASE_URL` at a new empty database

## Steps

1. **Backup** (old app still running): Settings → Backup → download JSON + Excel.  
   Optional: `pg_dump $DATABASE_URL > backup_before_upgrade.sql`

2. **Deploy** this `main` branch to Railway (same project, same `DATABASE_URL`).

3. **Schema sync** (non-destructive) after deploy / as release command:

```bash
cd backend && npx prisma db push && npx prisma generate
```

Adds only:
- `trips.driverId`, `trips.driverName` (nullable)
- table `payroll_lines`

4. **Optional:** Login as Super Admin → Settings → Danger Zone → **Recompute All Profits & Balances**

5. **Check:** Log Book, Clients, Vendors, Staff Emp IDs still present.

## Env vars (Railway)
- `DATABASE_URL` — existing Postgres (do not change)
- `JWT_SECRET` / `JWT_REFRESH_SECRET`
- `CORS_ORIGIN` — your frontend URL
- `NODE_ENV=production`
