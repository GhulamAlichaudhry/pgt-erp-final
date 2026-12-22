# 🚛 PGT International ERP — Production System

**Node.js + Express + PostgreSQL + React**

> Full-stack ERP with persistent database, JWT authentication, and real-time multi-user support.

> **ERP 2.0 (new):** a typed React + TypeScript frontend with a token-based design system, command palette, dark mode and rebuilt dashboard/log book/ledgers lives in [`frontend-v2/`](frontend-v2/). See [`docs/PHASE0-1.md`](docs/PHASE0-1.md). Run it with `npm run dev:v2` (port 5174) against the same backend. The original `frontend/` is still available on port 5173.
>
> **Multi-tenancy:** business data is isolated by tenant with automatic Prisma scoping; Super Admins can switch tenants from the top bar and manage them at `/tenants`. See [`docs/PHASE2-TENANCY.md`](docs/PHASE2-TENANCY.md).
>
> **Intelligence:** 30/60/90-day cash forecasting, anomaly detection and a deterministic natural-language analytics engine (no AI key required) at `/intelligence` and `/ask`. See [`docs/PHASE3-INTELLIGENCE.md`](docs/PHASE3-INTELLIGENCE.md).
>
> **Ecosystem:** scoped public REST API at `/api/v1`, HMAC-signed webhooks with retries, an offline-first mobile field app at `/field`, and an integrations console at `/integrations`. See [`docs/PHASE4-ECOSYSTEM.md`](docs/PHASE4-ECOSYSTEM.md).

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
│   │   ├── fleet.js          ← Vehicle management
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
│   │   ├── api.js            ← API client (all HTTP calls)
│   │   └── main.jsx          ← React entry point
│   └── vite.config.js        ← Dev server + proxy config
│
├── setup.bat / setup.sh      ← First-time setup scripts
├── start.bat / start.sh      ← Launch scripts
└── README.md                 ← This file
```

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
| POST | /v1/clients/:id/payments | Record payment |
| GET | /v1/fleet | List fleet |
| GET | /v1/expenses | Office cash register |
| GET | /v1/staff | Staff list |
| POST | /v1/payroll/process | Run monthly payroll |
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

# Leave unset on the live server. true arms the Super Admin data wipe.
# ALLOW_DATA_RESET=
```

---

## 📞 Support

Contact your Super Admin for a login. Company letterhead on printed invoices is configured in the app.

---

*PGT International ERP v3.0 — Confidential, Internal Use Only*
