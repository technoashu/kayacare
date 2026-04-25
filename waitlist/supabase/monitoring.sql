-- =====================================================================
-- Kaya — telemetry monitoring queries.
--
-- Operational queries the founder runs daily/weekly. Paste-able into
-- the Supabase SQL editor (service-role context — bypasses RLS).
--
-- Companion to `queries.sql` (signup/payments/waitlist) — this file
-- covers the post-2026-04-26 telemetry pipeline: translation_events,
-- ui_events, event_insert_errors, and the derived views.
--
-- POC-VOLUME CAVEAT
-- Yellow flags from `pipeline_health` fire on a ratio rule
-- (count_24h < 0.5 * avg_daily_7d, or > 5x). The migration adds an
-- `avg_daily_7d >= 1` floor to suppress day-1 noise, but at <50
-- events/day per source the ratio is still jumpy. Tune the rule
-- once we cross POC scale; today, ignore yellow on sources where
-- count_24h is in single digits.
-- =====================================================================


-- =====================================================================
-- A. pipeline_health alerts only
-- =====================================================================

-- Top of every founder check: only show sources that actually need
-- attention. `unknown` means the source hasn't fired yet at all (table
-- empty) — not actionable, not surfaced. Anything else, read the row.
select * from public.pipeline_health
where flag not in ('green', 'unknown');


-- =====================================================================
-- B. signal flow last 7 days
-- =====================================================================

-- Daily counts per event_type for translation_events. Sanity-check
-- the trust-gap signals (thumbs_*) and follow-up (copied/played) are
-- actually flowing alongside `translated`.
select
  (created_at at time zone 'UTC')::date as day,
  event_type,
  count(*) as n
from public.translation_events
where created_at > now() - interval '7 days'
group by day, event_type
order by day desc, n desc;

-- Same shape for ui_events. Watch the funnel: landing_visited >=
-- onboarding_viewed >= (onboarding_completed + onboarding_skipped).
select
  (created_at at time zone 'UTC')::date as day,
  event_type,
  count(*) as n
from public.ui_events
where created_at > now() - interval '7 days'
group by day, event_type
order by day desc, n desc;


-- =====================================================================
-- C. lifecycle state distribution
-- =====================================================================

-- One row per state. POC expectation: mostly never_started + trying.
-- A non-zero `paid_quiet` is a tell — paid users who aren't translating.
select state, count(*) as users
from public.user_lifecycle_state
group by state
order by users desc;


-- =====================================================================
-- D. drill-down cohorts (headline #4 + reconciliation)
-- =====================================================================

-- Voice meter warm: unpaid users at 75%+ of the 30-min free tier
-- (>=22.5 and <30 min). Pre-paywall outreach candidates.
select * from public.voice_meter_warm
order by voice_minutes_used desc;

-- Should-have-paid: unpaid users with >=10 translated events.
-- Same paywall conversation, different signal (translation count
-- not voice minutes).
select * from public.should_have_paid
order by translation_count desc;

-- Last-24h paid users — who converted overnight.
select email, display_name, paid_tier, paid_at, paid_transaction_id
from public.paid_users
where paid_at >= now() - interval '24 hours'
order by paid_at desc;

-- Unmatched Paddle transactions — payments whose customer email
-- isn't on `users` yet. Manual reconciliation candidates (whitelist
-- + pay-flag once the user signs up, or reach out directly).
select event_id, transaction_id, customer_email, price_id,
       amount_cents, currency, received_at
from public.unmatched_transactions
order by received_at desc;


-- =====================================================================
-- E. ICP match % (locked language list — see _lib/icp.js)
-- =====================================================================

-- Among completed onboarding profiles in the last 30 days, what %
-- match our ICP (migrant caregiver in Germany at A1–B2)?
-- LOCKED list — kept in sync with `waitlist/api/_lib/icp.js`. If
-- that file changes, change this query too (and re-run over history).
select
  count(*) filter (where primary_language is not null) as profiles_filled,
  count(*) filter (
    where primary_language in (
      'hi','ta','te','ml','kn','mr','bn','ur','gu','pa','as','mni','ne',
      'tl','ceb','ilo','vi','id','th',
      'ar','fa','tr',
      'sw',
      'pl','hu','ro','uk','ru','bg',
      'es','pt','pt-BR'
    )
    and german_level in ('beginner','daily','medical')
  ) as icp_match,
  round(
    100.0 * count(*) filter (
      where primary_language in (
        'hi','ta','te','ml','kn','mr','bn','ur','gu','pa','as','mni','ne',
        'tl','ceb','ilo','vi','id','th',
        'ar','fa','tr',
        'sw',
        'pl','hu','ro','uk','ru','bg',
        'es','pt','pt-BR'
      )
      and german_level in ('beginner','daily','medical')
    )::numeric / nullif(count(*) filter (where primary_language is not null), 0),
    1
  ) as icp_match_pct
from public.users
where created_at > now() - interval '30 days';


-- =====================================================================
-- F. error log (event_insert_errors)
-- =====================================================================

-- Per-source error counts in the last 24h with last_seen + a sample
-- message. If any row appears here, `pipeline_health` is already red
-- on `event_insert_errors` — this tells you which downstream is sick.
select
  source,
  count(*)               as errors_24h,
  max(created_at)        as last_seen,
  (array_agg(error_message order by created_at desc))[1] as sample_message
from public.event_insert_errors
where created_at > now() - interval '24 hours'
group by source
order by errors_24h desc;

-- Latest 10 errors with payload — for debugging once F1 surfaces a source.
select source, error_message, error_payload, created_at
from public.event_insert_errors
order by created_at desc
limit 10;


-- =====================================================================
-- G. trust gap (run only when translations exist)
-- =====================================================================

-- Top 5 input hashes by trust-gap rate over the last 7 days.
-- Trust gap = (thumbs_down on follow-up) + (originating row's
-- confidence_tier = 'uncertain'... actually 'rough_guess' is the legacy
-- label; current schema uses confidence_tier_enum so we approximate it
-- as confidence_tier in ('uncertain','unavailable','pending')) per
-- translated row. The hash collapses repeats of the same input.
-- Skip if `translated` count is zero — division by zero / empty result.
with translated as (
  select event_id, input_text_hash, engine, confidence_tier
  from public.translation_events
  where event_type = 'translated'
    and created_at > now() - interval '7 days'
    and input_text_hash is not null
),
follow_ups as (
  select parent_event_id, event_type
  from public.translation_events
  where event_type in ('thumbs_up', 'thumbs_down')
    and created_at > now() - interval '7 days'
)
select
  t.input_text_hash,
  count(*)                                                as translated_n,
  count(*) filter (where f.event_type = 'thumbs_down')    as thumbs_down_n,
  count(*) filter (
    where t.confidence_tier in ('uncertain','unavailable','pending')
  )                                                       as rough_guess_n,
  round(
    100.0 * (count(*) filter (where f.event_type = 'thumbs_down')
           + count(*) filter (
               where t.confidence_tier in ('uncertain','unavailable','pending')
             ))::numeric
         / nullif(count(*), 0),
    1
  ) as trust_gap_pct
from translated t
left join follow_ups f on f.parent_event_id = t.event_id
group by t.input_text_hash
having count(*) >= 3   -- ignore one-off hashes
order by trust_gap_pct desc, translated_n desc
limit 5;

-- Per-engine trust-gap rate over last 7d. If one engine carries the
-- gap, the cascade is mis-routing. If all engines are similar, the
-- glossary or prompt is the lever.
with translated as (
  select event_id, engine, confidence_tier
  from public.translation_events
  where event_type = 'translated'
    and created_at > now() - interval '7 days'
),
follow_ups as (
  select parent_event_id, event_type
  from public.translation_events
  where event_type = 'thumbs_down'
    and created_at > now() - interval '7 days'
)
select
  t.engine,
  count(*)                                              as translated_n,
  count(f.parent_event_id)                              as thumbs_down_n,
  count(*) filter (
    where t.confidence_tier in ('uncertain','unavailable','pending')
  )                                                     as rough_guess_n,
  round(
    100.0 * (count(f.parent_event_id)
           + count(*) filter (
               where t.confidence_tier in ('uncertain','unavailable','pending')
             ))::numeric
         / nullif(count(*), 0),
    1
  ) as trust_gap_pct
from translated t
left join follow_ups f on f.parent_event_id = t.event_id
group by t.engine
order by trust_gap_pct desc;


-- =====================================================================
-- H. fade alerts (active → fading in last 24h)
-- =====================================================================

-- Users whose lifecycle state is currently `fading` and whose last
-- activity was 3–4 days ago (i.e. they tipped from active→fading
-- inside the last 24h — the "what flipped today" cohort for headline
-- #2). For each, attach the engine + confidence_tier + tts_failed
-- of their most recent translation, so you can see *what flipped*
-- (a bad TTS attempt, an uncertain engine swap, etc.).
with fading_today as (
  select auth_user_id, last_active_date
  from public.user_lifecycle_state
  where state = 'fading'
    and last_active_date = (current_date - interval '4 days')::date
),
last_translation as (
  select distinct on (te.auth_user_id)
    te.auth_user_id,
    te.created_at      as last_translation_at,
    te.engine,
    te.confidence_tier,
    te.tts_failed
  from public.translation_events te
  join fading_today f on f.auth_user_id = te.auth_user_id
  where te.event_type = 'translated'
  order by te.auth_user_id, te.created_at desc
)
select
  f.auth_user_id,
  u.email,
  f.last_active_date,
  lt.last_translation_at,
  lt.engine,
  lt.confidence_tier,
  lt.tts_failed
from fading_today f
left join public.users u           on u.auth_user_id = f.auth_user_id
left join last_translation lt      on lt.auth_user_id = f.auth_user_id
order by f.last_active_date desc, lt.last_translation_at desc nulls last;
