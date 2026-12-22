# Full Parity Remediation (v2 vs legacy ERP)

This pass closes the functional gap between the original `frontend` app and the rebuilt `frontend-v2` experience. Every page now uses the same canonical formulas as the backend, and no feature from the original screens is missing in v2.

## Canonical formulas — single source of truth

`frontend-v2/src/lib/formulas.ts` is a direct TypeScript port of `frontend/src/lib/{balances,tax,statement,insights}.js` and `backend/lib/{balances,tax}.js`. Both runtime code and unit tests consume it.

| Calculation | Formula |
| --- | --- |
| Trip profit | `cFreight + weightStationCharges + clientHalting − vFreight + munshiyana − vendorHalting − vendorWeightStation` |
| GST invoice | `subTotal = cFreight + clientHalting`; `gst = round(subTotal × gst%)`; `gross = subTotal + gst`; `incomeTax = round(gross × 6%)`; `gstDeduction = gstDeduct20 ? round(gst × 20%) : 0`; `netReceivable = gross − incomeTax − gstDeduction` |
| Client balance | `opening + Σ billed(cFreight + clientHalting + WSC) − Σ client payments` |
| Vendor balance | `opening + Σ billed(vFreight + vendorHalting + vendorWSC − munshiyana) − Σ vendor payments` |
| Billed statuses | `Delivered`, `Invoiced`, `Paid` |
| Low-margin warning | Active-trip margin below 8% |
| Payroll | `advanceDeducted = min(advance, gross − otherDeductions)`; `netPay = gross − other − advanceDeducted` |

## Page coverage

| v2 route | Screen | Parity features |
| --- | --- | --- |
| `/` | Dashboard | Month/year/date-range period filter, executive briefing, KPIs with sparkbars, 3-month revenue/cost/profit trend, trip status progress, fleet donut, top clients, live alerts, quick actions, profit vs expense bars, recent trips with profit |
| `/trips` | Trip log book | Full `TripFormModal` (lump-sum/per-ton, all charges, GST breakdown, driver, inline party creation, duplicate/margin guards), filters, status tabs, inline status selector, full CSV columns, detail drawer, recycle bin |
| `/clients`, `/vendors` | Parties | Live balances, credit heat view, GST settings, credit days, WhatsApp reminders, client/vendor ledger with running balance, payment recording, CSV export |
| `/fleet` | Fleet management | Vehicles CRUD, broker binding, insurance alerts, utilization KPIs, vehicle scorecard |
| `/ledgers` | Ledgers | Receivables and payables modes, server-backed running-balance statements, bank selection, CSV export |
| `/cashflow` | Cash flow management | Daily cash flow with running balance, directors' funds, breakdown, expense register |
| `/staff` | Staff & payroll | Staff CRUD, advances/repayments, payroll preview with canonical deduction cap, process payroll, history and lines, CSV export |
| `/reports` | Reports & documents | 20 printable reports + full Excel workbook download |
| `/invoices` | FBR digital invoicing | Invoices, seller profile, service codes, buyer lookup, issue from trip, resubmit |
| `/settings` | Settings | Company profile, users & roles, audit, maintenance (recompute profits, guarded reset) |
| `/intelligence`, `/ask`, `/field`, `/integrations`, `/tenants` | Phases 2–4 | Preserved and wired into the unified navigation |

## Demo mode

`?demo=1` now seeds internally consistent data: trip figures are produced by the canonical profit/GST functions, party balances by the canonical balance functions, and statements by the canonical ledger builders. All parity screens have smoke tests in `src/test/parity.test.tsx`.

## Verification

- `frontend-v2`: `npm run typecheck`, `npm test -- --run` (36 tests), `npm run build`
- `backend`: `npm test` (69 passed, 1 pre-existing skip)
- Page-by-page headless Chrome screenshots in `screenshots/parity/`
