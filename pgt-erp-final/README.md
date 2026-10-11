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

**Login credentials:**
- Email: `ceo@pgtinternational.com`
- Password: `admin123`

> ⚠️ **Change your password immediately** after first login via Settings → Users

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

## 🔒 Default Users

| Name | Email | Password | Role |
|------|-------|----------|------|
| Awais (Owner) | ceo@pgtinternational.com | admin123 | Super Admin |
| Mazhar Javeed | mazhar@pgtinternational.com | admin123 | Accounts Manager |
| Karachi Ops | ops@pgtinternational.com | admin123 | Operations |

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

# Set environment variables
railway variables set JWT_SECRET=$(openssl rand -hex 32)
railway variables set JWT_REFRESH_SECRET=$(openssl rand -hex 32)
railway variables set NODE_ENV=production
railway variables set CORS_ORIGIN=https://erp.yourdomain.com

# Deploy
railway up
railway run npx prisma migrate deploy
railway run node prisma/seed.js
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

# JWT secrets (MUST be changed in production!)
JWT_SECRET="change-this-to-a-long-random-string"
JWT_REFRESH_SECRET="change-this-too"

# Server
PORT=3001
NODE_ENV=development

# Allowed frontend URL(s)
CORS_ORIGIN=http://localhost:5173
```

---

## 📞 Support

- **Owner:** Awais — ceo@pgtinternational.com
- **Phone:** 0300-1210706
- **Address:** PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal
- **NTN:** B223032

---

*PGT International ERP v3.0 — Confidential, Internal Use Only*
