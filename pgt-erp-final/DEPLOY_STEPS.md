# PGT ERP v2.0 — Deployment Guide

## What Changed (Safe — No Data Loss)
- New tables added (deleted_trips, staff_advances, custom_options)
- All existing data in trips, clients, vendors, fleet, staff is untouched

## Steps to Deploy on Railway

### 1. Backup first (ALWAYS)
Go to Railway → your PostgreSQL service → Connect tab
Run: `pg_dump $DATABASE_URL > backup_before_v2.sql`

### 2. Run migration (adds new tables only)
```bash
node backend/migrate.js
```
Or via Railway's exec console.

### 3. For SQLite (local dev)
```bash
cd backend
npx prisma db push
```

### 4. Deploy the new code
Push to your Railway-connected Git branch. Railway auto-builds.

## New Features Summary
1. **Login**: Password no longer auto-filled. Email saved for convenience.
2. **Recycle Bin**: Deleted trips go to bin. Click ♻️ to restore. Admin-only wipe.
3. **Staff Advance Ledger**: 📒 button per staff shows full transaction history.
   - Supports both Advance and Repayment entries
   - Updated on Staff Report and Payroll Print
4. **Custom Options**: 
   - Trip form → Vehicle Type: + button to add custom types
   - Trip form → Product: + button to add custom products  
   - Trip form → Route: + button to save custom destinations
   - "40 Ft Half Body" added to default vehicle types
