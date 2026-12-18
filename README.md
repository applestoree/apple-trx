# TRX Apps

React 18 + Vite + TypeScript storefront for Apple products at The Exchange TRX.

## Run locally

```bash
npm install
npm run dev
```

## Validate

```bash
npm run typecheck
npm run build
npm run lint
```

## Supabase

- Project: `apple-trx`
- Project ref: `kvqukqlyzhokwmkyntad`
- URL: `https://kvqukqlyzhokwmkyntad.supabase.co`
- Catalog: `/functions/v1/trx-products`
- Order creation: `/functions/v1/trx-orders`

Catalog data is fetched only through `trx-products`. Its deployed contract returns grouped products in `data`, each with a `variants` array, and pagination metadata in `meta`. List parameters include `search`, `type`, `brand`, `min_price`, `max_price`, `sort`, `page`, and `limit`. Product detail uses `item_group_id` alone.

The publishable key in `src/lib/supabase.ts` is intended for browser use. Never put service-role or private credentials in client code.

## Guest persistence

The app uses the required versioned localStorage keys: `trx_apps_cart_v1`, `trx_apps_wishlist_v1`, `trx_apps_recently_viewed_v1`, `trx_apps_profile_draft_v1`, and `trx_apps_guest_session_v1`.

## Checkout and remaining backend work

The selected project contains the live `trx-orders` Edge Function and `public.trx_orders` table. The function validates variant IDs and available quantity before inserting an order. Its current implementation does not reserve/decrement stock atomically, so checkout submission is disabled to avoid overselling. A server-side atomic inventory reservation/idempotency contract and order read endpoint are still required before production checkout and tracking can be enabled.

Payment gateway, courier tracking, voucher validation, and notification delivery are not configured. Those pages show explicit unavailable/empty states rather than fabricated data. The app does not use Supabase Auth.

TRX Apps is an independent retail experience, not an official Apple application.
