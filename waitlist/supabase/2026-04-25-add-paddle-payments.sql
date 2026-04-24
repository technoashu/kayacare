-- =====================================================================
-- Kaya — Paddle payment tracking.
--
-- Two things:
--   1. Columns on public.users to mark who's paid and when.
--   2. public.paddle_transactions: audit log of every transaction.completed
--      event, matched or not. Matches are set on the user row too; unmatched
--      rows (paid with an email that doesn't exist in public.users yet) are
--      still logged here so the founder can reconcile manually.
--
-- Webhook idempotency: event_id is UNIQUE — Paddle's retry-on-failure
-- pattern won't double-credit anyone, the second attempt conflicts and
-- the /api/paddle-webhook endpoint treats that as a no-op.
-- =====================================================================

-- 1) Columns on users
alter table public.users
  add column if not exists paid_at               timestamptz,
  add column if not exists paid_tier             text,
  add column if not exists paid_transaction_id   text;

create index if not exists users_paid_idx
  on public.users (paid_at) where paid_at is not null;

-- 2) Paddle transaction audit log
create table if not exists public.paddle_transactions (
  id                   bigserial primary key,
  event_id             text unique not null,      -- evt_* from Paddle; unique so retries are safe
  event_type           text not null,             -- transaction.completed, subscription.activated, etc.
  transaction_id       text not null,             -- txn_*
  customer_id          text,                      -- ctm_*
  customer_email       text,                      -- resolved via Paddle API after webhook arrives
  matched_auth_user_id uuid,                      -- public.users.auth_user_id, null if no match
  price_id             text,                      -- pri_*
  amount_cents         bigint,                    -- transaction.details.totals.total, in minor units
  currency             text,                      -- e.g. EUR, USD
  raw_payload          jsonb not null,            -- whole event body for debugging / audit
  received_at          timestamptz not null default now()
);

create index if not exists paddle_transactions_matched_idx   on public.paddle_transactions (matched_auth_user_id);
create index if not exists paddle_transactions_received_idx  on public.paddle_transactions (received_at desc);
create index if not exists paddle_transactions_email_idx     on public.paddle_transactions (customer_email);

alter table public.paddle_transactions enable row level security;
-- No policies — writes go through /api/paddle-webhook via service role only.
-- Founder reads via Supabase SQL editor (service role bypasses RLS).

comment on table public.paddle_transactions is
  'Audit of Paddle transaction.completed webhooks. One row per event_id. matched_auth_user_id is set when the customer email resolves to a public.users row; null rows are paid customers not yet on the platform (follow up manually).';

-- 3) Convenience views
drop view if exists public.paid_users;
create view public.paid_users as
select email, display_name, paid_tier, paid_at, paid_transaction_id
from public.users
where paid_at is not null
order by paid_at desc;

drop view if exists public.unmatched_transactions;
create view public.unmatched_transactions as
select event_id, transaction_id, customer_email, price_id, amount_cents, currency, received_at
from public.paddle_transactions
where matched_auth_user_id is null
order by received_at desc;
