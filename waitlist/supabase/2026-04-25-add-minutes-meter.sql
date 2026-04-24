-- =====================================================================
-- Kaya — free-tier minutes metering.
--
-- voice_minutes_used counts cumulative voice-translation audio duration
-- (seconds / 60) for each caregiver. Text translations and practice
-- sessions don't count — only voice. Updated by /api/voice-translate
-- after a successful translation, based on a duration_sec hint the
-- client passes along (derived from MediaRecorder start/stop times,
-- capped server-side at 120s per call to prevent abuse).
--
-- Free tier limit is enforced client-side for the CTA display
-- (MAX_FREE_MINUTES constant); server side, we just count.
-- =====================================================================

alter table public.users
  add column if not exists voice_minutes_used numeric(10,2) not null default 0;

-- Extend the metrics view with a usage snapshot
drop view if exists public.signup_metrics;
create view public.signup_metrics as
select
  count(*)                                                           as total_users,
  count(*) filter (where onboarded_at is not null)                   as onboarded_users,
  count(*) filter (where first_use_at is not null)                   as signups_with_first_use,
  count(*) filter (where created_at   >= now() - interval '4 days')  as users_last_4d,
  count(*) filter (where onboarded_at is not null
                   and onboarded_at   >= now() - interval '4 days')  as onboarded_last_4d,
  count(*) filter (where first_use_at is not null
                   and first_use_at   >= now() - interval '4 days')  as signups_last_4d,
  coalesce(sum(voice_minutes_used), 0)                               as total_minutes_used,
  coalesce(avg(voice_minutes_used) filter (where voice_minutes_used > 0), 0) as avg_minutes_per_active_user
from public.users;
