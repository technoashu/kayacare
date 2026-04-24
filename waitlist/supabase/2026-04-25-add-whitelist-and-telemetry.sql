-- =====================================================================
-- Kaya — whitelist flag on users + signin-funnel telemetry.
--
-- Two things here:
--  1) whitelisted_at on public.users — stamped by an admin flow when a
--     caregiver is approved for closed-beta access. Nullable; the index
--     is partial (WHERE whitelisted_at IS NOT NULL) so it only carries
--     approved rows, keeping it tiny.
--  2) public.signin_events — append-only telemetry for the signup/
--     signin funnel. No FK to auth.users because events are logged
--     before the auth row exists (e.g. signup_email_submitted fires
--     from the form before Supabase creates the user). Writes come
--     from /api/signin-event using the service role; RLS is default-
--     deny and there are no policies, so clients cannot read or write
--     directly.
--
-- signup_metrics view is extended with a whitelisted_users count. We
-- drop-then-create (not create-or-replace) because Postgres won't let
-- you add a column in the middle of an existing view definition — the
-- established pattern in earlier migrations.
--
-- signin_funnel view gives a per-event-type count over the last 7 days
-- plus a pct_of_first column (share of the first funnel step) so we
-- can eyeball drop-off at a glance.
-- =====================================================================

-- 1) Whitelist + defensively ensure voice_minutes_used exists too
--    (the signup_metrics view below references voice_minutes_used, which is
--    normally created by 2026-04-25-add-minutes-meter.sql. Repeating the
--    alter here makes this migration safe to run out of order.)
alter table public.users
  add column if not exists whitelisted_at     timestamptz,
  add column if not exists voice_minutes_used numeric(10,2) not null default 0;

create index if not exists users_whitelisted_idx
  on public.users (whitelisted_at)
  where whitelisted_at is not null;

-- 2) signin_events table
create table if not exists public.signin_events (
  id               bigserial    primary key,
  anon_session_id  uuid,                              -- client-generated, for pre-auth stitching
  auth_user_id     uuid,                              -- nullable; no FK (may precede auth.users row)
  event_type       text         not null,
  failure_reason   text,
  user_agent       text,
  created_at       timestamptz  not null default now()
);

create index if not exists signin_events_auth_user_idx   on public.signin_events (auth_user_id);
create index if not exists signin_events_anon_idx        on public.signin_events (anon_session_id);
create index if not exists signin_events_created_idx     on public.signin_events (created_at desc);
create index if not exists signin_events_event_type_idx  on public.signin_events (event_type);

alter table public.signin_events enable row level security;
-- No policies added → default deny for anon/authenticated clients.
-- All writes go through /api/signin-event using the service-role key.

comment on table public.signin_events is
  'Append-only funnel telemetry (signup + signin). Writes come from /api/signin-event via the service role — RLS is default-deny with no policies. auth_user_id has no FK because events may be logged before the auth.users row exists.';

-- Defensive: re-assert the SELECT policy on public.users. It's originally
-- defined in 2026-04-24-add-user-profile.sql; the signin/signup/forgot-password
-- pages depend on it to read whitelisted_at for the current user. Keeping it
-- here too so this migration is safe to run out of order without silently
-- locking every user out of the whitelist gate.
drop policy if exists "users_can_read_own_profile" on public.users;
create policy "users_can_read_own_profile" on public.users
  for select using (auth.uid() = auth_user_id);

-- 3) Extend signup_metrics with a whitelisted count.
-- NOTE: drop-then-create (not create-or-replace) because column ordering
-- conflicts with the previous view definition — matches the pattern used
-- in 2026-04-25-add-user-profile.sql and 2026-04-25-add-minutes-meter.sql.
drop view if exists public.signup_metrics;
create view public.signup_metrics as
select
  count(*)                                                           as total_users,
  count(*) filter (where onboarded_at is not null)                   as onboarded_users,
  count(*) filter (where whitelisted_at is not null)                 as whitelisted_users,
  count(*) filter (where first_use_at is not null)                   as signups_with_first_use,
  count(*) filter (where created_at   >= now() - interval '4 days')  as users_last_4d,
  count(*) filter (where onboarded_at is not null
                   and onboarded_at   >= now() - interval '4 days')  as onboarded_last_4d,
  count(*) filter (where first_use_at is not null
                   and first_use_at   >= now() - interval '4 days')  as signups_last_4d,
  coalesce(sum(voice_minutes_used), 0)                               as total_minutes_used,
  coalesce(avg(voice_minutes_used) filter (where voice_minutes_used > 0), 0) as avg_minutes_per_active_user
from public.users;

comment on view public.signup_metrics is
  'Aggregate counts for GrowthX submission. Query: select * from public.signup_metrics;';

-- 4) signin_funnel view — per-event counts over the last 7 days + drop-off %
-- pct_of_first is the count relative to the first step in the funnel
-- (signup_email_submitted), so you can eyeball drop-off at each stage.
-- Always emits all 8 funnel steps (zero-filled where no events exist in
-- the window) via a values-list LEFT JOIN, so dashboards don't go blank.
-- NOTE: pct_of_first can exceed 100 when a later step (e.g. signin_attempted)
-- has more events than new signups in the window — this is expected for
-- any returning-user traffic.
drop view if exists public.signin_funnel;
create view public.signin_funnel as
with steps(event_type, sort_order) as (values
  ('signup_email_submitted',1), ('signup_password_set',2), ('signup_email_verified',3),
  ('signin_attempted',4), ('signin_succeeded',5), ('signin_failed',6),
  ('forgot_password_requested',7), ('forgot_password_completed',8)
),
counts as (
  select event_type, count(*)::bigint as count
  from public.signin_events
  where created_at >= now() - interval '7 days'
  group by event_type
),
first_step as (
  select count from counts where event_type = 'signup_email_submitted'
)
select
  s.event_type,
  coalesce(c.count, 0) as count,
  case
    when coalesce((select count from first_step), 0) = 0 then 0::bigint
    else round(100.0 * coalesce(c.count, 0) / (select count from first_step))::bigint
  end as pct_of_first
from steps s
left join counts c using (event_type)
order by s.sort_order;

comment on view public.signin_funnel is
  'Per-event-type counts over the last 7 days with pct_of_first = share of signup_email_submitted, for drop-off visibility.';
