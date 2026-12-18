# TRX Apps

Mobile-first storefront foundation built with React, Vite, and TypeScript from `designSystem.json` and `prompt.md`.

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

## Architecture

- React 18, Vite, TypeScript, React Router
- lucide-react icons
- Supabase Edge Function catalog adapter
- Product variants grouped by `item_group_id`
- Versioned localStorage for guest cart, wishlist, and profile name
- App shell capped at 500px; MainContent is the only scrolling region

## Product catalog

Uses the endpoint explicitly specified in the build prompt:
`https://kvqukqlyzhokwmkyntad.supabase.co/functions/v1/trx-products`

Expected response: `{ success: boolean, count: number, data: Product[] }`. Client sends `Accept: application/json`.

The Design System document contains a different historical endpoint. The prompt endpoint was selected as the more specific build instruction and must be confirmed against the deployed function before production.

## Checkout integration status

Checkout is intentionally not presented as a completed transaction. No verified order-creation Edge Function contract or confirmed `trx_orders` schema was available in the repository. No client-side order write or payment success is fabricated. Verify the backend contract before enabling order submission.

## Security

- No service-role key or private secret is included.
- Guest state is stored locally and is not an authenticated account.
- Payment and courier integrations are not configured.
- Do not expose private credentials in `VITE_*` variables.

## Decisions and limitations

- Root uses `height: 100%` from `prompt.md`, resolving its conflict with `100vh` in the Design System.
- Guest-only flow; no Supabase Auth or login/register.
- Home, Shop, and Profile use BottomNav. Other routes omit it.
- Address book, voucher, real payment, order creation/tracking, reviews, and notification services remain pending verified backend contracts.
- TRX Apps is an independent retail experience, not an official Apple application.