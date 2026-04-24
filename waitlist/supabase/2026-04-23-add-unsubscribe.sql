-- =====================================================================
-- Migration: add unsubscribe support to the waitlist table.
-- Run this once in Supabase SQL Editor.
-- =====================================================================

-- Add the two new columns (idempotent).
alter table public.waitlist
  add column if not exists unsubscribe_token text,
  add column if not exists unsubscribed_at   timestamptz;

-- Backfill tokens for rows that existed before this migration.
update public.waitlist
   set unsubscribe_token = gen_random_uuid()::text
 where unsubscribe_token is null;

-- Enforce NOT NULL + default so every new row gets a token automatically.
alter table public.waitlist
  alter column unsubscribe_token set default gen_random_uuid()::text,
  alter column unsubscribe_token set not null;

-- Unique index so /api/unsubscribe?token=X can look up in O(1).
create unique index if not exists waitlist_unsub_token_idx
  on public.waitlist(unsubscribe_token);

-- Partial index — most queries for "who should we still email?" filter
-- out unsubscribed users. This makes those queries fast.
create index if not exists waitlist_active_idx
  on public.waitlist(id)
  where unsubscribed_at is null;
