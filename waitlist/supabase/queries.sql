-- =====================================================================
-- Kaya — post-ship monitoring queries.
--
-- The habit (per engineering-process memory): after shipping a feature,
-- write the query that tells you whether it's working. Keep them in
-- version control. Run from the Supabase SQL editor or psql.
--
-- Grouped by feature. Newest at top — this file grows over time.
-- =====================================================================


-- =====================================================================
-- 2026-04-25 — Paddle payments
-- =====================================================================

-- Q8. Paid users — who's bought, when, and at what tier.
select email, display_name, paid_tier, paid_at, paid_transaction_id
from public.paid_users;


-- Q9. Payment counts by window.
select
  count(*)                                             as paid_all_time,
  count(*) filter (where paid_at >= now() - interval '24 hours') as paid_last_24h,
  count(*) filter (where paid_at >= now() - interval '7 days')   as paid_last_7d,
  count(*) filter (where paid_at >= now() - interval '30 days')  as paid_last_30d
from public.users
where paid_at is not null;


-- Q10. Unmatched transactions — Paddle payments where the customer's email
--      isn't on our users table yet. Manual reconciliation candidates.
--      If a row shows up here, you likely need to whitelist + pay-flag the
--      user manually once they sign up (or reach out to them directly).
select event_id, transaction_id, customer_email, price_id,
       amount_cents, currency, received_at
from public.unmatched_transactions;


-- Q11. Full revenue + conversion funnel: signups → onboarded → paid.
select
  count(*)                                                 as total_users,
  count(*) filter (where onboarded_at is not null)         as onboarded,
  count(*) filter (where first_use_at is not null)         as first_used,
  count(*) filter (where paid_at is not null)              as paid,
  round(100.0 * count(*) filter (where paid_at is not null)
              / nullif(count(*), 0), 2)                    as pct_paid,
  round(100.0 * count(*) filter (where paid_at is not null)
              / nullif(count(*) filter (where first_use_at is not null), 0), 2)
    as pct_paid_of_active
from public.users;


-- Q12. Full Paddle event stream — includes all event types (not just
--      transaction.completed). Useful for debugging delivery issues.
select event_id, event_type, transaction_id, customer_email,
       matched_auth_user_id, price_id, amount_cents, currency, received_at
from public.paddle_transactions
order by received_at desc
limit 50;


-- =====================================================================
-- 2026-04-25 — signup + onboarding + minutes metering
-- =====================================================================

-- Q1. The submission-level summary numbers.
--     Hand this straight to GrowthX judges as the rubric evidence.
select * from public.signup_metrics;


-- Q2. Funnel: signed up → onboarded → first-use.
--     Tells you where users drop off. If onboarded << signed_up, the
--     onboarding screen is too heavy. If first_use << onboarded, the
--     translator isn't delivering value on first touch.
select
  count(*)                                                           as signed_up,
  count(*) filter (where onboarded_at is not null)                   as onboarded,
  count(*) filter (where first_use_at is not null)                   as first_used,
  count(*) filter (where voice_minutes_used > 0)                     as actually_talked,
  round(100.0 * count(*) filter (where onboarded_at is not null) / nullif(count(*), 0), 1)  as pct_onboarded,
  round(100.0 * count(*) filter (where first_use_at is not null) / nullif(count(*), 0), 1)  as pct_first_used
from public.users
where created_at >= now() - interval '4 days';


-- Q3. Recent signups — smoke-test the flow is wiring up cleanly.
select
  id,
  email,
  created_at,
  onboarded_at,
  first_use_at,
  display_name,
  primary_language,
  german_level,
  voice_minutes_used
from public.users
order by created_at desc
limit 20;


-- Q4. Minutes consumption across all users.
--     If this approaches Sarvam credit budget, shout at founder.
select
  count(*) filter (where voice_minutes_used > 0) as active_voice_users,
  coalesce(sum(voice_minutes_used), 0)           as total_minutes,
  coalesce(avg(voice_minutes_used) filter (where voice_minutes_used > 0), 0) as avg_per_active_user,
  coalesce(max(voice_minutes_used), 0)           as heaviest_single_user,
  count(*) filter (where voice_minutes_used >= 30) as users_over_free_limit
from public.users;


-- Q5. Users onboarded but zero first-use: the "signed up but scared of the
--     mic" cohort. Might be an onboarding-to-translator-flow confusion.
select id, email, created_at, onboarded_at, primary_language, german_level
from public.users
where onboarded_at is not null
  and first_use_at is null
  and onboarded_at >= now() - interval '4 days'
order by onboarded_at desc;


-- =====================================================================
-- 2026-04-24 — waitlist
-- =====================================================================

-- Q6. Waitlist totals + language distribution.
select
  language,
  count(*)                                    as total,
  count(*) filter (where unsubscribed_at is null) as still_subscribed,
  count(*) filter (where consent is true)     as explicit_consent
from public.waitlist
group by language
order by total desc;


-- Q7. Last 24h of waitlist signups.
select name, email, language, phone_country, created_at, substring(hopes for 80) as hopes_preview
from public.waitlist
where created_at >= now() - interval '24 hours'
order by created_at desc;


-- =====================================================================
-- one-off / future home
-- =====================================================================

-- When translation_events + thumbs telemetry land, queries for:
--   thumbs-up rate
--   low-confidence flag rate
--   back-translation divergence distribution
--   fallback-engine hit rate
-- will go here. See PROJECT.md "success metrics" for the acceptance numbers.
