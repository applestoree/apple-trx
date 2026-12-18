-- Remove the optional order event history table.
-- The trigger/function cleanup is completed in the follow-up reconciliation migration.
drop table if exists public.trx_order_events;
