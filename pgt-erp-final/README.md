# 🚛 PGT International ERP — Production System

**Node.js + Express + SQLite/PostgreSQL + React**

> Full-stack ERP with persistent database, JWT authentication, and real-time multi-user support.

---

## 🚀 Quick Start (Laptop)

### Prerequisites
- **Node.js 18+** — Download from https://nodejs.org (choose LTS)
- **PostgreSQL** — local database (schema uses `provider = "postgresql"`)
  - Example: create user/db `pgt` / `pgt_erp`, then set `DATABASE_URL` in `backend/.env`
  - Template: see `backend/.env.example`

### Step 1: Setup (run once)
**Windows:**
```
Double-click setup.bat
```

**Mac / Linux:**
```bash
chmod +x setup.sh start.sh
./setup.sh
```

### Step 2: Start the system
**Windows:**
```
Double-click start.bat
```

**Mac / Linux:**
```bash
./start.sh
```

### Step 3: Open in browser
```
http://localhost:5173
```

Sign in with an account an administrator created for you. On a brand-new empty database, `npm run db:seed` prints a one-time password in the terminal. That command does nothing if any user already exists, and it never changes an existing password. Do not run it against the live database.

---

## 📁 Project Structure

```
pgt-erp/
├── backend/                  ← Node.js/Express API
│   ├── server.js             ← Main server entry
│   ├── middleware/auth.js    ← JWT authentication
│   ├── routes/               ← API endpoints
│   │   ├── auth.js           ← Login, logout, refresh
│   │   ├── trips.js          ← Log Book CRUD
│   │   ├── clients.js        ← Client accounts
│   │   ├── vendors.js        ← Vendor/broker accounts
│   │   ├── fleet.js          ← Vehicle numbers used on trips
│   │   ├── assets.js         ← Things PGT owns
│   │   ├── finance.js        ← Expenses, staff, payroll
│   │   └── reports.js        ← Reports and dashboard data
│   ├── prisma/
│   │   ├── schema.prisma     ← Database schema
│   │   └── seed.js           ← Initial data load
│   ├── .env                  ← Your local config (not committed)
│   └── .env.example          ← Template for .env
│
├── frontend/                 ← React + Vite UI
│   ├── src/
│   │   ├── App.jsx           ← Main application (all UI)
│   │   ├── pages/NewTrip.jsx ← New trip in three questions (rules: lib/quickTrip.js, words: lib/tripWords.js)
│   │   ├── api.js            ← API client (all HTTP calls)
│   │   └── main.jsx          ← React entry point
│   └── vite.config.js        ← Dev server + proxy config
│
├── setup.bat / setup.sh      ← First-time setup scripts
├── start.bat / start.sh      ← Launch scripts
└── README.md                 ← This file
```

---

## 🚚 How a trip is entered

- **New Trip** and **Copy** in the Log Book open the easy form: which client, which job, then vehicle numbers and weights. One vehicle or many go in the same list, and each line is saved as its own trip through `POST /v1/trips`.
- Rates, GST and munshiyana come from the last trip of that job and are always shown. They follow the same rules as the full form (`lib/balances.js`, `lib/tax.js`).
- **Full form** inside the easy form, and **Edit** in the Log Book, open the form with every box.
- Lines that are not saved yet stay in the browser for three days. If the connection drops while saving, the next Save first looks whether the trip was already stored.
- Marking a trip **Delivered** asks for halting and weigh station charges.
- The easy form is in English and Urdu.

---

## 🔒 Users

Accounts are created in Settings by a Super Admin, or by the seed on an empty local database. Passwords are not listed here. The six roles are Super Admin, Manager Finance, Accounts Manager, Operations, Data Entry, and Report Viewer.

---

## 🛠 Common Commands

```bash
# Backend only
cd backend
npm run dev          # Start with auto-reload
npm run db:studio    # Visual database browser
npm run db:seed      # Re-seed demo data

# Frontend only
cd frontend
npm run dev          # Start dev server
npm run build        # Build for production
```

---

## 🌐 Deployment to Live Domain (Railway)

When ready to go live, follow these steps:

### 1. Database

The Prisma schema already uses PostgreSQL. On Railway, add the PostgreSQL plugin so `DATABASE_URL` is set automatically.

### 2. Deploy to Railway

```bash
# Install Railway CLI
npm install -g @railway/cli
railway login

# Create project
railway init
railway add --plugin postgresql

# Set environment variables BEFORE the new version boots.
# Use two different values. The server exits if either is missing or still a placeholder.
railway variables set JWT_SECRET=$(openssl rand -hex 32)
railway variables set JWT_REFRESH_SECRET=$(openssl rand -hex 32)
railway variables set NODE_ENV=production
railway variables set CORS_ORIGIN=https://pgt-erp-final-production.up.railway.app

# Deploy. Do not run the seed against the live database.
railway up
```

### 3. Deploy frontend to Vercel

```bash
cd frontend
VITE_API_URL=https://your-railway-url.railway.app/v1 npm run build
npx vercel --prod
```

### 4. Add custom domain
- In Vercel Dashboard → Settings → Domains → Add `erp.pgtinternational.com`
- Add CNAME record at your domain registrar

---

## 🔑 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /v1/auth/login | Login with email + password |
| GET | /v1/trips | List all trips |
| POST | /v1/trips | Create new trip |
| PUT | /v1/trips/:id | Edit trip |
| DELETE | /v1/trips/:id | Delete trip |
| GET | /v1/clients | List clients with balances |
| GET | /v1/clients/:id/ledger | Client ledger entries |
| POST | /v1/payments | Record client or vendor payment |
| GET | /v1/fleet | Vehicle numbers used on trips |
| GET | /v1/assets | Things PGT owns (POST, PUT and DELETE to maintain them) |
| GET | /v1/expenses | Office cash register |
| GET | /v1/staff | Staff list |
| GET | /v1/payroll/preview?month=2026-09 | What running a month would pay (nothing is saved) |
| POST | /v1/payroll/process | Run payroll for this month or a past month, once per month |
| PATCH | /v1/payroll/:id | Move a payroll to the month it was for (Super Admin) |
| DELETE | /v1/payroll/:id | Take a wrong payroll back (Super Admin) |
| GET | /v1/reports/pnl | Profit & Loss |

---

## ⚙️ Environment Variables

```env
# backend/.env

# PostgreSQL (required — matches prisma schema provider)
DATABASE_URL="postgresql://pgt:pgt@localhost:5432/pgt_erp"

# JWT secrets. Required in production. Two different random strings, 32+ characters.
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
JWT_SECRET="change-this-to-a-long-random-string"
JWT_REFRESH_SECRET="change-this-too"

# Server
PORT=3001
NODE_ENV=development

# Allowed frontend URL(s). * is ignored. The app's own host is allowed automatically.
CORS_ORIGIN=http://localhost:5173

# A backup is saved in the database every night (Settings > Backup).
# BACKUP_RECIPIENTS=owner@example.com   # also email each daily backup (needs SMTP_*)
```

---

## 📞 Support

Contact your Super Admin for a login. Company letterhead on printed invoices is configured in the app.

---

*PGT International ERP v3.0 — Confidential, Internal Use Only*
