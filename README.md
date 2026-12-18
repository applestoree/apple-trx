# TRX Apps

React 18 + Vite + TypeScript storefront for Apple products at The Exchange TRX.

## Run locally

```bash
npm install
cp .env.example .env.local
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, then run:

```bash
npm run dev
```

The browser configuration uses only the Supabase project URL and publishable key. Vite exposes `VITE_*` values to browser code: never place a service-role key, secret key, database password, or other private credential in these variables. The client accepts the modern `sb_publishable_` format or a legacy JWT whose role is `anon`; it rejects secret/service-role keys, including legacy service-role JWTs.

## Validate

```bash
npm run typecheck
npm run build
npm run lint
```

A valid Supabase URL and publishable key are required when the application initializes. The application rejects missing or malformed values and refuses keys with the Supabase secret/service-role prefixes.

## Environment

`.env.example` is the canonical template. Copy it to `.env.local` and supply the project publishable key. Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until the backend migration chain, rate limiting, deployed Edge Functions, and controlled order verification have all passed and a separate production approval is granted.

## Supabase

- Project: `apple-trx`
- Project ref: `kvqukqlyzhokwmkyntad`
- URL: `https://kvqukqlyzhokwmkyntad.supabase.co`
- Catalog: `/functions/v1/trx-products`
- Order creation and guest order reads: `/functions/v1/trx-orders`

Catalog data is fetched only through `trx-products`. Its deployed contract returns grouped products in `data`, each with a `variants` array, and pagination metadata in `meta`. List parameters include `search`, `type`, `brand`, `min_price`, `max_price`, `sort`, `page`, and `limit`. Product detail uses `item_group_id` alone.

## Commerce architecture

- `public.trx_products` is the catalog source of truth.
- `quantity_to_sell_on_facebook` is retained as a Meta catalog feed attribute. It is not a stock ledger and is not used to validate checkout quantity.
- There is no `trx_inventory` table, inventory reservation, stock decrement, or stock validation.
- `public.trx_orders` is the order record and the single idempotency ledger.
- `idempotency_key` is unique and required. Retries using the same key and guest session return the existing order.
- Server-side product prices are read from `trx_products` and copied into the order item snapshot.
- Guest checkout is supported without Supabase Auth.
- Shipping method is `pickup`; pickup location is L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia.
- Manual payment methods are `cash`, `bank_transfer`, and `duitnow_qr`.

See [Commerce Orders](docs/COMMERCE-ORDERS.md) for the RPC contract, rate limits, migration history, and regression tests. See [Live Migration Reconciliation](docs/LIVE-MIGRATION-RECONCILIATION.md) for the read-only live comparison and version mapping. See [Production Verification Checklist](docs/PRODUCTION-VERIFICATION-CHECKLIST.md) for production-readiness gates. The former inventory design is retained as a deprecated historical note in [Inventory Reservation](docs/INVENTORY-RESERVATION.md).

## Guest persistence

The app uses versioned localStorage keys:
- `trx_apps_cart_v1`
- `trx_apps_wishlist_v1`
- `trx_apps_recently_viewed_v1`
- `trx_apps_profile_draft_v1`
- `trx_apps_guest_session_v1`

Guest order reads are scoped by the high-entropy guest session UUID stored on the device. Clearing guest data also removes the local capability needed to read that session's orders.

## Migration ownership

This repository contains the TRX commerce migration slice. The connected Supabase project also hosts WhatsApp backend objects whose migration history is maintained separately. Do not run a full-project reset from this repository alone; use the appropriate migration source for every service sharing the project.

The commerce CI job replays the commerce migrations in an isolated PostgreSQL database. It does not deploy migrations or Edge Functions to the live Supabase project.

## Remaining integrations

Online payment processing, voucher validation, WhatsApp order notifications, courier tracking, and live courier location are separate integrations. The app must not imply that these integrations have completed when they are not configured.

TRX Apps is an independent retail experience, not an official Apple application.
