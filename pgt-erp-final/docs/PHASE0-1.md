# PGT ERP 2.0 — Phase 0 + Phase 1

This branch (`feature/phase0-1-foundation-experience`) delivers the foundation and the rebuilt experience layer together. The existing backend business logic and the original `frontend/` are preserved untouched.

## What changed

### Phase 0 — Foundation

| Item | Location |
| --- | --- |
| Version control + feature branch | `main` baseline → `feature/phase0-1-foundation-experience` |
| New typed frontend | `frontend-v2/` — React 18, TypeScript strict, Vite 5, React Router 6 |
| Design tokens | `frontend-v2/src/styles/tokens.css` — semantic colors, spacing, radius, shadows, light/dark themes |
| Component library | `frontend-v2/src/components/ui.tsx`, `Icon.tsx`, `charts.tsx` — Card, StatCard, Badge, Modal, Skeleton, Toast, theme provider, dependency-free SVG charts |
| Typed API client | `frontend-v2/src/lib/api.ts` — all `/v1` endpoints, JWT refresh, shared session key with v1 |
| Data hooks | `frontend-v2/src/lib/hooks.ts` — `useAsync`, `useDebounced`, `useLocalStorage` |
| Test harness | Vitest + Testing Library, 8 tests across format helpers and UI primitives |
| CI | `.github/workflows/ci.yml` — backend tests, frontend typecheck/test/build |
| Database migrations | `backend/prisma/migrations/20261221000000_baseline/migration.sql` — full baseline generated from `schema.prisma` |

### Phase 1 — Experience

| Screen | Route | What it does |
| --- | --- | --- |
| Login | `/login` | Split-screen sign-in, shared session with v1, error toasts |
| Dashboard | `/` | Period filter (all / month / last month / year), KPI cards, monthly revenue/cost/profit chart, trip pipeline donut, top clients, recent trips, skeleton loading |
| Trip log book | `/trips` | Server-side search + status filters + pagination, dense table, detail drawer with status transitions and soft delete, CSV export, new-trip modal |
| Ledgers | `/ledgers` | Live AR/AP from `/reports/receivables` and `/reports/payables`, party drill-down into ledger entries, record-payment modal |
| Clients / Vendors / Fleet / Invoices / Audit | `/clients`, `/vendors`, `/fleet`, `/invoices`, `/audit` | Searchable record tables with detail drawers |
| Reports | `/reports` | Month-scoped P&L and portfolio snapshot |
| Expenses & payroll | `/finance` | Expense ledger with add/delete, payroll history |
| Ask PGT | `/ask` | Copilot chat with live alert sidebar and suggested prompts |
| Settings | `/settings` | Theme switching, account and role, integration status |

Shell features: collapsible sidebar, mobile drawer, sticky topbar, ⌘K / Ctrl+K command palette with keyboard navigation, dark mode, toast notifications, responsive layout down to 360 px.

## Run locally

```bash
# 1. Backend (PostgreSQL must be running; configure backend/.env)
cd backend && npm install && npm run setup && npm start

# 2. New frontend (port 5174, proxies /v1 and /api to :3001)
cd frontend-v2 && npm install && npm run dev
```

Open `http://localhost:5174`. The original app remains at `http://localhost:5173` via `cd frontend && npm run dev`.

Root shortcuts: `npm run dev:v2`, `npm run build:v2`, `npm test:v2`.

## Quality checks (passing)

```
npm run typecheck  → 0 errors
npm test           → 2 files, 8 tests passed
npm run build      → 51 modules, 235 KB JS / 19.7 KB CSS (72.8 KB gzip JS)
```

Session is stored under `pgt_session` in `sessionStorage`, so signing in on v1 carries over to v2 and vice versa.

## Deliberately out of scope for these phases

- Multi-tenancy / branch isolation (Phase 2)
- Workflow & approval engine, event bus, real-time sync (Phase 2)
- Cash-flow forecasting, OCR, anomaly models (Phase 3)
- Open API, webhooks, mobile field app, partner integrations (Phase 4)

The backend is unchanged in this branch except for the added baseline migration — the valuable domain logic stays exactly where it is.
