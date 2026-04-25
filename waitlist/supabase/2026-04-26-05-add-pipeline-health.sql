-- =====================================================================
-- Kaya — pipeline_health view: heartbeat per event source.
--
-- One row per source. Columns:
--   source            — table name (or logical equivalent)
--   last_seen         — max(created_at) on that source (or null if empty)
--   count_24h         — rows in last 24h
--   avg_daily_7d      — avg rows/day over last 7d (count/7)
--   expected_max_gap  — if last_seen is older than this, flag = red
--   flag              — 'green' | 'yellow' | 'red' | 'unknown'
--
-- Flag rules (top to bottom; first match wins):
--   - source = 'event_insert_errors'  → red if any rows in last 24h, else green.
--                                        (Any error in last 24h means *something*
--                                         else is sick — surface it loud.)
--   - last_seen IS NULL               → unknown (table empty; no signal).
--   - now() - last_seen > expected_max_gap → red (heartbeat missing).
--   - avg_daily_7d >= 1 and count_24h < 0.5 * avg_daily_7d → yellow (volume halved).
--   - avg_daily_7d >= 1 and count_24h > 5 * avg_daily_7d   → yellow (volume spiked).
--     (Floor of 1/day suppresses day-1 noise on freshly-deployed
--      sources like paddle_transactions, users (signups),
--      practice_attempts at POC scale where avg < 1.)
--   - else                             → green.
--
-- DEVIATION FROM SCOPING DOC: The scoping doc references created_at on
-- paddle_transactions, but the actual column is received_at (see
-- 2026-04-25-add-paddle-payments.sql). Using received_at here.
--
-- The view is security_invoker = true so the founder reads as service
-- role and gets every source. Anon clients don't have policies on the
-- underlying tables → would see empty rows; that's fine.
--
-- DEPENDS ON: translation_events (Slice A), ui_events (Slice B),
-- event_insert_errors (this slice). These migrations land together.
--
-- DAY-1 UNKNOWN STORM:
--   `unknown` = no events ever; expected on freshly-deployed sources
--   until first event lands. For actionable alerts use:
--     where flag not in ('green', 'unknown')
-- =====================================================================

drop view if exists public.pipeline_health;
create view public.pipeline_health with (security_invoker = true) as
with sources as (
  select 'signin_events'::text as source,
         (select max(created_at) from public.signin_events) as last_seen,
         (select count(*)        from public.signin_events where created_at > now() - interval '24 hours')::bigint as count_24h,
         (select count(*) / 7.0  from public.signin_events where created_at > now() - interval '7 days')           as avg_daily_7d,
         interval '4 hours'      as expected_max_gap
  union all
  select 'translation_events',
         (select max(created_at) from public.translation_events),
         (select count(*)        from public.translation_events where created_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0  from public.translation_events where created_at > now() - interval '7 days'),
         interval '4 hours'
  union all
  select 'practice_attempts',
         (select max(created_at) from public.practice_attempts),
         (select count(*)        from public.practice_attempts where created_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0  from public.practice_attempts where created_at > now() - interval '7 days'),
         interval '24 hours'
  union all
  select 'paddle_transactions',
         -- Column is received_at (not created_at); see header comment.
         (select max(received_at) from public.paddle_transactions),
         (select count(*)         from public.paddle_transactions where received_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0   from public.paddle_transactions where received_at > now() - interval '7 days'),
         interval '7 days'
  union all
  select 'ui_events',
         (select max(created_at) from public.ui_events),
         (select count(*)        from public.ui_events where created_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0  from public.ui_events where created_at > now() - interval '7 days'),
         interval '4 hours'
  union all
  select 'users (signups)',
         (select max(created_at) from public.users),
         (select count(*)        from public.users where created_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0  from public.users where created_at > now() - interval '7 days'),
         interval '24 hours'
  union all
  select 'event_insert_errors',
         (select max(created_at) from public.event_insert_errors),
         (select count(*)        from public.event_insert_errors where created_at > now() - interval '24 hours')::bigint,
         (select count(*) / 7.0  from public.event_insert_errors where created_at > now() - interval '7 days'),
         null::interval -- error log: any non-zero count_24h is the flag
)
select
  source,
  last_seen,
  count_24h,
  round(avg_daily_7d::numeric, 1) as avg_daily_7d,
  expected_max_gap,
  case
    when source = 'event_insert_errors'
      then case when count_24h > 0 then 'red' else 'green' end
    when last_seen is null
      then 'unknown'
    when expected_max_gap is not null
      and (now() - last_seen) > expected_max_gap
      then 'red'
    when avg_daily_7d >= 1 and count_24h::numeric < 0.5 * avg_daily_7d
      then 'yellow'
    when avg_daily_7d >= 1 and count_24h::numeric > 5   * avg_daily_7d
      then 'yellow'
    else 'green'
  end as flag
from sources;

comment on view public.pipeline_health is
  'Heartbeat per event source. One row per source with flag in (green, yellow, red, unknown). Read at top of founder report; show only non-green rows to keep noise low. Canonical query: select * from public.pipeline_health where flag != ''green'';';
