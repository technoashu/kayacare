-- =====================================================================
-- Kaya — derived views for the founder report.
--
-- Four views, all with security_invoker = true so they respect the
-- caller's RLS rather than the view owner's. Reads happen from the
-- Supabase SQL editor (service role bypasses RLS) so the practical
-- effect at POC is "service role can see everything, anon sees
-- nothing" — same as the underlying tables.
--
-- Views:
--   1) user_activity_by_day  — per-user-per-day rollup; foundation for
--      fade, returners, lifecycle states. Unions translation_events
--      (event_type = 'translated') with practice_attempts.
--   2) user_lifecycle_state — six-state classifier (never_started,
--      trying, active, fading, lapsed, paid_quiet). Powers headline #2
--      (fade count) and state transitions.
--   3) voice_meter_warm — drill-down for headline #4. Users at 75%+
--      of the 30-min free voice tier and not yet paid.
--   4) should_have_paid — drill-down for headline #4. Unpaid users
--      with ≥10 'translated' events. Threshold locked at 10 (see
--      TELEMETRY-SCOPING.md decisions-locked).
--
-- NOTE: This migration depends on Slice A having shipped its
-- translation_events table (2026-04-26-add-translation-events.sql).
-- The two migrations land in the same merge — neither will run
-- standalone. If you're applying out of order, run Slice A first.
-- =====================================================================

-- 1) Per-user-per-day activity rollup
drop view if exists public.user_activity_by_day;
create view public.user_activity_by_day with (security_invoker = true) as
select
  auth_user_id,
  (created_at at time zone 'UTC')::date as activity_date,
  'translation'::text                   as activity_kind
from public.translation_events
where auth_user_id is not null
  and event_type = 'translated'
union all
select
  auth_user_id,
  (created_at at time zone 'UTC')::date,
  'practice'::text
from public.practice_attempts
where auth_user_id is not null;

comment on view public.user_activity_by_day is
  'Per-user-per-day activity rollup. Union of translation_events (event_type=translated) and practice_attempts. Foundation for fade count, returners, and lifecycle state.';

-- 2) Lifecycle state — six states
--
-- Order of CASE branches is load-bearing — the first match wins. Read
-- top to bottom:
--   paid_quiet (no first_use): paid user who never translated. Caught
--                  before never_started so a paying customer isn't
--                  mis-labelled as "never_started."
--   never_started: no first_use_at at all (signed up, never translated).
--   paid_quiet:    paid, but quiet >7d (or never active). Special-cased
--                  before the activity rules so a paid lapser is "quiet"
--                  not "lapsed."
--   trying:        first_use_at within last 3d. New users get this until
--                  they accumulate enough activity to be "active."
--   active:        ≥2 distinct activity_dates in last 7d, OR last_active
--                  within last 3d (catches power users with one big day).
--   fading:        last_active 3–7d ago.
--   lapsed:        last_active >7d ago, not paid (caught by paid_quiet
--                  earlier).
drop view if exists public.user_lifecycle_state;
create view public.user_lifecycle_state with (security_invoker = true) as
with activity as (
  select
    auth_user_id,
    max(activity_date)                                              as last_active_date,
    count(distinct activity_date) filter (
      where activity_date >= (current_date - interval '7 days')::date
    )                                                               as active_days_7d
  from public.user_activity_by_day
  group by auth_user_id
)
select
  u.auth_user_id,
  u.created_at                       as signup_at,
  u.first_use_at,
  u.paid_at,
  a.last_active_date,
  coalesce(a.active_days_7d, 0)      as active_days_7d,
  case
    when u.first_use_at is null and u.paid_at is not null
      then 'paid_quiet'
    when u.first_use_at is null
      then 'never_started'
    when u.paid_at is not null
      and (a.last_active_date is null
           or a.last_active_date < (current_date - interval '7 days')::date)
      then 'paid_quiet'
    when u.first_use_at >= (now() - interval '3 days')
      then 'trying'
    when coalesce(a.active_days_7d, 0) >= 2
      then 'active'
    when a.last_active_date >= (current_date - interval '3 days')::date
      then 'active'
    when a.last_active_date >= (current_date - interval '7 days')::date
      then 'fading'
    else 'lapsed'
  end                                as state
from public.users u
left join activity a on a.auth_user_id = u.auth_user_id;

comment on view public.user_lifecycle_state is
  'Six-state lifecycle classifier per user (never_started, trying, active, fading, lapsed, paid_quiet). Powers fade-count headline. CASE order is load-bearing — see migration source.';

-- 3) Voice-meter warm prospects
--   75% of 30-minute free tier = 22.5 minutes. Threshold is a guess;
--   tune at 4 weeks per TELEMETRY-SCOPING.md.
-- warm = approaching the line. Users >= 30 min are 'over-meter unpaid' — different cohort, separate view if needed later.
drop view if exists public.voice_meter_warm;
create view public.voice_meter_warm with (security_invoker = true) as
select
  auth_user_id,
  voice_minutes_used,
  paid_at
from public.users
where voice_minutes_used >= 22.5
  and voice_minutes_used < 30
  and paid_at is null;

comment on view public.voice_meter_warm is
  'Drill-down for headline #4. Users at 75%+ of the 30-min free voice tier (>=22.5 and <30) and not yet paid.';

-- 4) Should-have-paid
--   Unpaid users with ≥10 'translated' events. Threshold locked at 10
--   per decisions-locked; tune at 4 weeks.
drop view if exists public.should_have_paid;
create view public.should_have_paid with (security_invoker = true) as
select
  u.auth_user_id,
  count(te.id) filter (where te.event_type = 'translated') as translation_count
from public.users u
left join public.translation_events te
  on te.auth_user_id = u.auth_user_id
where u.paid_at is null
group by u.auth_user_id
having count(te.id) filter (where te.event_type = 'translated') >= 10;

comment on view public.should_have_paid is
  'Drill-down for headline #4. Unpaid users with >=10 translated events. Threshold locked at 10 — see TELEMETRY-SCOPING.md decisions-locked.';
