# Inventory Reservation — Deprecated

> **Status: DEPRECATED.** This document describes an earlier inventory-reservation architecture and is retained only as historical context. It is not an implementation guide and must not be used to configure the current TRX Apps backend.

The current approved design does not use `public.trx_inventory`, inventory reservation, stock decrement, or stock validation.

Current decisions:

- `public.trx_products.quantity_to_sell_on_facebook` is a Meta catalog feed attribute, not a transactional inventory ledger.
- `public.trx_orders` is the single order and idempotency record.
- Checkout quantities are not checked against stock.
- Order item prices are calculated from server-side `trx_products` data.
- Checkout supports guest sessions, manual payment methods, and pickup.

For the current architecture, migration sequence, rate limiting, and regression tests, see [Commerce Orders](COMMERCE-ORDERS.md).

Do not restore the old inventory migration or enable inventory-aware Edge Function code.
