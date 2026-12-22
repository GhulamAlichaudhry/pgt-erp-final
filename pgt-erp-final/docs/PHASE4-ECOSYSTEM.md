# Phase 4 — Ecosystem

Phase 4 opens the ERP to external systems and field staff. It adds a scoped public API, signed webhooks with a delivery ledger, an offline-first mobile field app, and an integrations console. It builds on the tenant isolation from Phase 2 and the intelligence layer from Phase 3.

## 1. Public REST API

Base path: `/api/v1`. Authenticate with `Authorization: Bearer <key>` or `X-API-Key: <key>`.

| Method | Path | Required scope |
| --- | --- | --- |
| GET | `/status` | any valid key |
| GET | `/trips?limit=&cursor=` | `read:trips` |
| GET | `/trips/:id` | `read:trips` |
| GET | `/clients?limit=` | `read:clients` |
| GET | `/reports/overview` | `read:reports` |
| PATCH | `/trips/:id/status` | `write:trips` |

- Keys are `pgt_live_…`, stored as SHA-256 hashes; the plaintext is shown only at creation.
- Every key belongs to one tenant and runs inside that tenant's context. A key created for tenant A cannot read tenant B.
- Available scopes: `read:trips`, `write:trips`, `read:clients`, `read:reports`, `read:finance`. Default: read-only trips/clients/reports.
- Rate limit: `PUBLIC_API_RATE_LIMIT` per hour per key (default 600). Last use is recorded.
- Missing scopes return HTTP 403 with the required scope named.

## 2. Webhooks

Super Admins can create endpoints at `/integrations` → Webhooks. Events:

| Event | Emitted when |
| --- | --- |
| `trip.created` | A trip is booked (UI, API or field sync) |
| `trip.status_changed` | A trip status changes (UI or public API) |
| `payment.recorded` | A client/vendor payment is posted |
| `invoice.submitted` | A tax invoice is submitted to FBR |

Delivery contract:

```
POST <your-url>
X-PGT-Event: trip.created
X-PGT-Delivery: 12
X-PGT-Timestamp: 1797...
X-PGT-Signature: sha256=<hmac>
```

The signature is `HMAC-SHA256(secret, timestamp + "." + rawBody)` using the webhook secret shown once at creation. Verify with a constant-time comparison and reject timestamps older than five minutes.

Failed deliveries are recorded with status, attempts, HTTP response and error. They retry at 30 s, 2 min and 10 min (4 attempts total) via a system-context sweep every 60 seconds. The full log is available from the Integrations console and `GET /v1/integrations/webhooks/:id/deliveries`.

Management endpoints (JWT, Super Admin): `/v1/integrations/{events,connectors,api-keys,webhooks}` plus webhook test, update, delete and delivery log.

## 3. Mobile field app

`/field` is a mobile-first, offline-capable trip capture screen.

- Trips are written to a local queue (`localStorage`) first, so capture works with no connection.
- **Sync** sends queued trips through the normal `/v1/trips` endpoint with the signed-in session. Failures stay in the queue with an error message and can be retried.
- The app is installable as a PWA: `manifest.webmanifest`, an SVG icon and a service worker that caches only the app shell. API responses are never cached, so field data is never stale from the service worker.
- Datalists suggest known clients, brokers and vehicles when online; free text entry still works offline.

## 4. Integrations console

`/integrations` has four tabs: API keys, Webhooks, Connectors and Event catalog. Secrets are revealed once in a copyable dialog. Connectors show built-in/available/planned status for FBR, webhooks, public API, bank feeds, WhatsApp, fleet maps and e-commerce.

## 5. Data model

Migration `20261221020000_ecosystem` adds three tenant-scoped models: `ApiKey`, `Webhook` and `WebhookDelivery`. All three are registered in `TENANT_MODELS`, so the automatic Prisma scoping applies to them too. No existing business model changed.

## 6. Validation

- Backend: 69 passed, 0 failed (1 pre-existing skip), including 7 ecosystem tests.
- Frontend: typecheck clean, 14/14 tests passed (5 new offline-queue tests), production build succeeds.
- Real PostgreSQL: all three migrations applied cleanly on a fresh database; login, key creation, scoped reads, 403 on missing scope, webhook creation, trip creation, webhook delivery (HTTP 204), signature verification and a public-API status change all verified end-to-end.
- Demo preview (`?demo=1`) supports all new screens.

## 7. Known limits

- API keys are tenant-bound but not user-bound; revocation is a single `isActive` flag.
- Webhook signatures authenticate the sender but there is no inbound replay database on the receiver side.
- Field sync posts complete trips; partial/offline editing of existing trips is not supported yet.
- Bank feed, WhatsApp, maps and e-commerce connectors are catalog entries only — not implemented adapters.
