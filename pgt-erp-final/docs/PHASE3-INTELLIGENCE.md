# Phase 3 — Intelligence

Phase 3 adds a forward-looking intelligence layer to the ERP. It works with the
existing tenancy and read-only permission model and does **not** require an
external AI key.

## What was built

### Backend (`backend/lib/intelligence/`)

- **`forecast.js`** — 30/60/90-day cash projection from aged receivables and
  payables. Collection and settlement probabilities are explicit constants and
  returned with the result; recurring operating expenses are the average monthly
  outflow in the last 90 days. Pure functions, no clock or I/O.
- **`anomalies.js`** — nine rule families: duplicate trips, low-margin active
  trips, overdue client/vendor balances, receivable concentration, FBR failures,
  insurance expiry, stale open trips and projected cash gaps. Reuses the existing
  `shape.js` helpers so the numbers match the rest of the app.
- **`nl.js`** — deterministic natural-language analytics engine. Maps a question
  to one of 11 intents (cash, forecast, receivables, payables, P&L, trips,
  low-margin, anomalies, fleet, FBR, summary), parses period/limit parameters
  (including Roman Urdu keywords), and answers only from the supplied snapshot.
  Every answer is role-gated using the same `roleSatisfies()` helper as Ask PGT.
- **`service.js`** — composes the existing `loadBriefingSnapshot`, `ageClients`,
  `ageVendors` and `cashPosition` loaders with the modules above. All database
  reads go through the tenant-scoped Prisma client.

### API (`backend/routes/intelligence.js`, mounted at `/v1/intelligence`)

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/summary` | financial roles | Combined snapshot: forecast, cash, anomalies, top balances |
| GET | `/forecast` | financial roles | 30/60/90-day projection |
| GET | `/anomalies` | authenticated | Detected signals with severity and screen links |
| POST | `/ask` | authenticated | Natural-language question, deterministic and role-aware |
| GET | `/capabilities` | authenticated | Engine info and example questions |

### Frontend (`frontend-v2/`)

- New **Intelligence** page (`/intelligence`): four KPI cards, cash-flow chart,
  receivable exposure ranking, and a filterable signal feed with links to the
  relevant screen. Added to the sidebar and command palette.
- **Ask PGT** upgraded with an engine switch: **PGT Intelligence** (deterministic,
  works without any key) and **AI copilot** (the existing Ask PGT LLM path).
  Answers now render tables, source links and follow-up questions.
- Demo mode (`?demo=1`) supports all new endpoints and questions.

## Key design decisions

- **No LLM dependency for the new engine.** The AI copilot still needs
  `AI_API_KEY`; the new intelligence engine does not. This matters because the
  development environment has no database or AI key configured.
- **Grounded answers only.** Every number comes from the loaded snapshot; the
  engine never invents figures and never writes data.
- **Role-aware.** Financial questions are denied for roles that cannot see those
  reports, matching the existing tool gates.
- **Assumptions are visible.** The forecast returns its probability table and
  assumptions in the API response, and the UI shows them next to the chart.

## Validation

- Backend: **63 passed, 0 failed** (1 pre-existing skip), including 6 new
  intelligence tests covering forecast maths, anomaly rules, intent parsing,
  period extraction and role gating.
- Frontend: typecheck 0 errors, **9/9 tests passed**, production build succeeds.
- Server smoke test passed with the new route mounted.

## Notes / next iteration

- The forecast is a planning estimate from aging buckets, not a payment promise.
  A future version can calibrate probabilities from historical payment timing.
- Anomaly detection currently runs on demand. Phase 4 can schedule it and push
  high-severity signals through webhooks or notifications.
- The LLM copilot and the deterministic engine are separate by design; a future
  version can let the LLM call the intelligence engine as a tool.
