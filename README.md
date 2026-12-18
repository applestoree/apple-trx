# TRX Apps

React 18 + Vite + TypeScript storefront for Apple products at The Exchange TRX.

## Run locally

\`\`\`bash
npm install
npm run dev
\`\`\`

## Validate

\`\`\`bash
npm run typecheck
npm run build
npm run lint
\`\`\`

## Environment

Copy `.env.example` to `.env.local`. Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until the backend rollout and inventory verification are complete.

## Supabase

- Project: \`apple-trx\`
- Project ref: \`kvqukqlyzhokwmkyntad\`
- URL: \`https://kvqukqlyzhokwmkyntad.supabase.co\`
- Catalog: \`/functions/v1/trx-products\`
- Order creation and guest order reads: \`/functions/v1/trx-orders\`

Catalog data is fetched only through \`trx-products\`. Its deployed contract returns grouped products in \`data\`, each with a \`variants\` array, and pagination metadata in \`meta\`. List parameters include \`search\`, \`type\`, \`brand\`, \`min_price\`, \`max_price\`, \`sort\`, \`page\`, and \`limit\`. Product detail uses \`item_group_id\` alone.

The browser uses the publishable key only. Never put a service-role key or other private credential in client code.

## Guest persistence

The app uses versioned localStorage keys:
- \`trx_apps_cart_v1\`
- \`trx_apps_wishlist_v1\`
- \`trx_apps_recently_viewed_v1\`
- \`trx_apps_profile_draft_v1\`
- \`trx_apps_guest_session_v1\`

Guest order reads are scoped by the high-entropy guest session UUID stored on the device. Clearing guest data also removes the local capability needed to read that session's orders.

## Inventory and orders

The backend implementation is in:
- \`supabase/migrations/20261218000100_atomic_inventory_reservation.sql\`
- \`supabase/functions/trx-products/index.ts\`
- \`supabase/functions/trx-orders/index.ts\`
- \`supabase/tests/trx_inventory_reservation_test.sql\`

The migration introduces \`public.trx_inventory\` as the inventory source of truth. It stores on-hand and reserved quantities separately. Order creation reserves all variants atomically in one Postgres transaction, uses an idempotency key to make retries safe, and snapshots server-side product prices. A cancellation releases the reservation; completion converts reserved units into sold units. Product-feed deletion is blocked while a variant has active reservations. The product Edge Function exposes available stock as \`stock_on_hand - reserved_quantity\`.

**Production inventory is not populated yet.** At the last read-only check, all 199 rows in \`public.trx_products\` had \`quantity_to_sell_on_facebook IS NULL\`; there were no positive stock values. The migration seeds inventory only from non-null legacy quantities, so it will intentionally create no stock rows for the current catalog. Do not fabricate inventory quantities. Store-approved stock data must be loaded into \`public.trx_inventory\` before checkout can be enabled.

Checkout is gated by \`VITE_TRX_ORDERS_ATOMIC_ENABLED=true\`. Keep it \`false\` until all of the following are verified on the selected Supabase project:
1. Apply the inventory migration.
2. Populate \`trx_inventory\` from an authoritative stock source.
3. Deploy the inventory-aware \`trx-products\` and atomic \`trx-orders\` Edge Functions with JWT verification disabled, preserving their existing public function contract.
4. Run the SQL regression script against an isolated test database and verify concurrent reservation behavior.
5. Add and verify an approved abuse-control mechanism for the public no-JWT order endpoint.
6. Perform a controlled end-to-end order, cancellation, and completion test.

The public no-JWT order endpoint also needs rate limiting or bot mitigation; idempotency alone does not prevent spam orders. No production migration or Edge Function deployment was performed as part of this branch work. Do not enable checkout before those steps.

### Loading approved inventory

Only use quantities supplied by the store's actual inventory source. The inventory table is service-role only and has RLS enabled without public policies. Inventory administration must use an approved server-side/admin workflow; never expose write access from the browser.

### Remaining external integrations

Voucher validation, payment processing, notification delivery, courier tracking, and live courier location are not configured. Their pages communicate those limitations instead of inventing data or successful integrations. The order tracking page displays the store-recorded order and fulfilment status only.

TRX Apps is an independent retail experience, not an official Apple application.
