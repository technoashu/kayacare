-- =====================================================================
-- Kaya — UI emitter events (Slice B of telemetry build).
--
-- One row per UI moment (page view, picker tap, consent submit, etc.).
-- Best-effort. Anon emission keyed on `anon_session_id` (cookie set on
-- first landing-page visit; persists pre- and post-auth). When a Bearer
-- token is present on emission, the server resolves and stores
-- `auth_user_id` alongside the session id.
--
-- See TELEMETRY.md §7 for the live event catalogue and emission map.
-- =====================================================================

-- 1) Enum of UI event types (locked — extend by migration only)
do $$ begin
  create type public.ui_event_type as enum (
    'landing_visited',
    'onboarding_viewed',
    'onboarding_skipped',
    'onboarding_completed',
    'language_picker_opened',
    'language_picker_tapped',
    'pricing_viewed',
    'consent_started',
    'consent_submitted'
  );
exception when duplicate_object then null;
end $$;

-- 2) Append-only event table
create table if not exists public.ui_events (
  id              bigserial primary key,
  auth_user_id    uuid references public.users(auth_user_id),
  anon_session_id uuid not null,
  event_type      public.ui_event_type not null,

  -- generic event-specific payload, kept small.
  -- e.g. { "selected_lang":"hi", "is_supported":false }
  --      { "referrer":"https://t.co/abc" }
  --      { "signed_in": true }
  --      { "time_on_page_ms": 12345 }
  payload         jsonb,

  created_at      timestamptz not null default now()
);

-- Drop the previously-shipped event_id column if it exists. No code
-- references it (unlike translation_events.parent_event_id which joins
-- back from related tables). Idempotent — no-op on fresh databases.
alter table public.ui_events drop column if exists event_id;

-- 3) Indexes per scoping doc — three covering query patterns.
--    a. by-session-time: anon_session_id is the join key for funnel tracing
--    b. by-type-time: count/group by event_type, e.g. counts per day
--    c. by-user-time: per-user funnel views post-auth (partial — only signed-in rows)
create index if not exists ui_events_session_time_idx
  on public.ui_events (anon_session_id, created_at desc);

create index if not exists ui_events_type_time_idx
  on public.ui_events (event_type, created_at desc);

create index if not exists ui_events_user_time_idx
  on public.ui_events (auth_user_id, created_at desc)
  where auth_user_id is not null;

-- 4) RLS — service role bypasses. No anon policy means no anon read/write
--    via PostgREST; emission flows through /api/ui-event using the service
--    role key (server-side only). Reads via Supabase SQL editor.
alter table public.ui_events enable row level security;

comment on table public.ui_events is
  'UI emitter events (page views, picker taps, consent state). One row per moment. anon_session_id is the always-present join key; auth_user_id is set when the emission happens with a Bearer token. Best-effort — see /api/ui-event.';

-- =====================================================================
-- 5) Server-side onboarding-skip backfill.
--
-- Called ad-hoc via SQL editor for now (cron-ize later — see PIPELINE.md).
-- Idempotent: only inserts a `onboarding_skipped` row for sessions that
-- viewed onboarding ≥30 min ago, never completed, and don't already have
-- a skip row. Returns the number of rows inserted.
--
-- Run weekly (or daily) until a real cron job is wired up:
--   select public.backfill_onboarding_skips();
-- =====================================================================
create or replace function public.backfill_onboarding_skips()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_count integer;
begin
  with abandoned as (
    select
      v.anon_session_id,
      v.auth_user_id,
      max(v.created_at) as last_viewed_at
    from public.ui_events v
    where v.event_type = 'onboarding_viewed'
      and v.created_at < now() - interval '30 minutes'
      -- no completed event for this session
      and not exists (
        select 1 from public.ui_events c
        where c.anon_session_id = v.anon_session_id
          and c.event_type = 'onboarding_completed'
      )
      -- no skip already recorded for this session
      and not exists (
        select 1 from public.ui_events s
        where s.anon_session_id = v.anon_session_id
          and s.event_type = 'onboarding_skipped'
      )
    group by v.anon_session_id, v.auth_user_id
  ),
  ins as (
    insert into public.ui_events (anon_session_id, auth_user_id, event_type, payload)
    select
      a.anon_session_id,
      a.auth_user_id,
      'onboarding_skipped'::public.ui_event_type,
      jsonb_build_object('source', 'server_backfill_30min')
    from abandoned a
    returning 1
  )
  select count(*) into inserted_count from ins;
  return inserted_count;
end;
$$;

comment on function public.backfill_onboarding_skips() is
  'Ad-hoc backfill (run from SQL editor): inserts onboarding_skipped rows for sessions whose onboarding_viewed is ≥30 min old with no onboarding_completed and no existing skip row. Idempotent. Cron-ize once cadence is known.';

-- Lock execute privilege to service_role only. The function is SECURITY
-- DEFINER and writes to ui_events; PostgREST exposes any function with
-- public/anon/authenticated execute by default, so we strip those grants
-- explicitly. SQL editor + service_role key continue to work.
revoke execute on function public.backfill_onboarding_skips() from public, anon, authenticated;
grant  execute on function public.backfill_onboarding_skips() to service_role;
