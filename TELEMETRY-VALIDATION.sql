-- =============================================================================
-- Kaya — telemetry staging-validation script
-- =============================================================================
-- Run via Supabase SQL editor (service_role context) after:
--   1) the 5 new migrations apply (2026-04-26-01..05)
--   2) the new code is deployed
--
-- Each phase is independent. Walk top-to-bottom on first run; revisit a phase
-- when something looks off. After staging validation passes, archive this file
-- (or fold the useful queries into TELEMETRY.md).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Phase 1 — schema sanity (run immediately after migrations apply)
-- Expected: every query returns without "relation does not exist".
-- -----------------------------------------------------------------------------

-- 1a. Tables exist
select 'translation_events'  as object, count(*) as row_count from public.translation_events
union all
select 'ui_events',                      count(*) from public.ui_events
union all
select 'event_insert_errors',            count(*) from public.event_insert_errors;

-- 1b. Views exist
select 'user_activity_by_day' as object, count(*) as row_count from public.user_activity_by_day
union all
select 'user_lifecycle_state',           count(*) from public.user_lifecycle_state
union all
select 'voice_meter_warm',               count(*) from public.voice_meter_warm
union all
select 'should_have_paid',               count(*) from public.should_have_paid
union all
select 'pipeline_health',                count(*) from public.pipeline_health;

-- 1c. Enums have the right values
select t.typname, e.enumlabel
from pg_type t
join pg_enum e on e.enumtypid = t.oid
where t.typname in ('translation_event_type', 'confidence_tier_enum', 'ui_event_type')
order by t.typname, e.enumsortorder;
-- Expect: translation_event_type — 7 values incl. 'translation_failed'
-- Expect: confidence_tier_enum  — 6 values incl. 'pending', 'unavailable', 'deferred'
-- Expect: ui_event_type         — 9 values

-- 1d. Key indexes exist on the new tables
select c.relname as index_name, t.relname as table_name
from pg_class c
join pg_index i on i.indexrelid = c.oid
join pg_class t on t.oid = i.indrelid
where t.relname in ('translation_events', 'ui_events', 'event_insert_errors')
order by t.relname, c.relname;

-- 1e. Function exists with correct privileges
select n.nspname as schema, p.proname as function, r.rolname as grantee
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
left join lateral (
  select aclexplode.grantee::regrole::text as rolname
  from aclexplode(p.proacl)
) r on true
where p.proname = 'backfill_onboarding_skips' and n.nspname = 'public';
-- Expect: service_role has EXECUTE; public/anon/authenticated do not.


-- -----------------------------------------------------------------------------
-- Phase 2 — pipeline health snapshot (run anytime; this is your daily check)
-- -----------------------------------------------------------------------------

-- 2a. All sources, full status
select * from public.pipeline_health order by source;
-- Day 1: most rows = 'unknown' (no events yet). 'event_insert_errors' = 'green'.
-- After smoke tests: all flip to 'green' as events flow.

-- 2b. Actionable alerts only (matches what the founder report header shows)
select * from public.pipeline_health where flag not in ('green', 'unknown');
-- Expect: empty unless something's actually broken.


-- -----------------------------------------------------------------------------
-- Phase 3 — event flow verification (run after browser smoke tests)
-- -----------------------------------------------------------------------------

-- 3a. Per-event-type counts in last 24h
select event_type, count(*) as last_24h
from public.translation_events
where created_at > now() - interval '24 hours'
group by event_type
order by last_24h desc;

select event_type, count(*) as last_24h
from public.ui_events
where created_at > now() - interval '24 hours'
group by event_type
order by last_24h desc;

-- 3b. Verify parent_event_id linkage (translated → thumbs/copied/played follow-ups)
select
  t.event_id        as translated_event_id,
  t.engine,
  t.confidence_tier,
  count(f.id)       as follow_up_count,
  array_agg(distinct f.event_type) filter (where f.event_type is not null) as follow_up_types
from public.translation_events t
left join public.translation_events f on f.parent_event_id = t.event_id
where t.event_type = 'translated'
  and t.created_at > now() - interval '24 hours'
group by t.event_id, t.engine, t.confidence_tier
order by follow_up_count desc
limit 20;
-- Expect: rows with thumbs_up/thumbs_down/copied/played in follow_up_types.

-- 3c. Repeat-within-30s sanity check
-- NOTE: query MUST include event_type='translated' or the partial index is skipped.
select t1.input_text_hash, count(*) as repeats
from public.translation_events t1
join public.translation_events t2
  on t2.input_text_hash = t1.input_text_hash
 and t2.event_type = 'translated'
 and t2.created_at between t1.created_at and t1.created_at + interval '30 seconds'
 and t2.event_id != t1.event_id
where t1.event_type = 'translated'
  and t1.created_at > now() - interval '24 hours'
group by t1.input_text_hash
order by repeats desc
limit 10;

-- 3d. Confidence-tier distribution (validates the honesty states actually fire)
select engine, confidence_tier, count(*) as n
from public.translation_events
where event_type = 'translated'
  and created_at > now() - interval '7 days'
group by engine, confidence_tier
order by engine, n desc;
-- Expect: gemini/groq null-confidence rows = 'pending'.
-- Expect: mymemory/helsinki null-confidence rows = 'unavailable'.

-- 3e. Translation-failed rate (cascade-fail tracking)
select
  count(*) filter (where event_type = 'translated')        as ok_count,
  count(*) filter (where event_type = 'translation_failed') as failed_count,
  round(
    100.0 * count(*) filter (where event_type = 'translation_failed')
         / nullif(count(*) filter (where event_type in ('translated','translation_failed')), 0),
    2
  ) as failure_rate_pct
from public.translation_events
where created_at > now() - interval '24 hours';


-- -----------------------------------------------------------------------------
-- Phase 4 — lifecycle + drill-down views (sanity check the report data)
-- -----------------------------------------------------------------------------

-- 4a. Lifecycle state distribution
select state, count(*) as users
from public.user_lifecycle_state
group by state
order by users desc;
-- Expect at POC: mostly 'never_started' or 'trying'. Few/none in 'paid_quiet'.

-- 4b. voice_meter_warm cohort (drill-down for headline #4)
select * from public.voice_meter_warm order by voice_minutes_used desc;
-- Expect: 0 rows until someone hits [22.5, 30) min unpaid.

-- 4c. should_have_paid cohort (drill-down for headline #4)
select * from public.should_have_paid order by translation_count desc;
-- Expect: 0 rows until someone hits 10+ translations unpaid.

-- 4d. ICP match % among completed onboarding profiles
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


-- -----------------------------------------------------------------------------
-- Phase 5 — error log (should usually be empty)
-- -----------------------------------------------------------------------------

-- 5a. Errors per source in last 24h
select source, count(*) as errors_24h, max(created_at) as last_seen
from public.event_insert_errors
where created_at > now() - interval '24 hours'
group by source
order by errors_24h desc;

-- 5b. Latest 10 errors with payload (for debugging)
select source, error_message, error_payload, created_at
from public.event_insert_errors
order by created_at desc
limit 10;


-- -----------------------------------------------------------------------------
-- Phase 6 — onboarding skip backfill (run ≥30 min after manually testing skip)
-- -----------------------------------------------------------------------------

-- 6a. Run the server-side backfill (idempotent)
select public.backfill_onboarding_skips();

-- 6b. Verify the skip funnel
select event_type, count(*) as last_24h
from public.ui_events
where event_type in ('onboarding_viewed', 'onboarding_completed', 'onboarding_skipped')
  and created_at > now() - interval '24 hours'
group by event_type
order by event_type;
-- Expect: onboarding_viewed >= (completed + skipped). Skip path tested.


-- -----------------------------------------------------------------------------
-- Phase 7 — optional: partial-index usage check
-- -----------------------------------------------------------------------------
-- Run only after some translation_events rows exist. Confirms the planner is
-- using the partial index for repeat-within-30s (gotcha N1: query MUST include
-- event_type='translated' predicate).

-- explain analyze
-- select * from public.translation_events
-- where event_type = 'translated'
--   and input_text_hash = (
--     select input_text_hash from public.translation_events
--     where event_type = 'translated' and input_text_hash is not null
--     limit 1
--   )
--   and created_at > now() - interval '30 seconds';
-- Look for: "Index Scan using translation_events_hash_idx" — partial index hit.
-- If you see "Seq Scan" instead, the query rewrites the predicate and skips the index.
