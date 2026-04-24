-- =====================================================================
-- Kaya — caregiver profile fields + RLS policy for reading own profile.
--
-- The onboarding screen (/app/onboarding/) writes to these fields via
-- /api/user-profile (service-role key, validated). Clients read their
-- own profile via Supabase JS + the SELECT policy below to check the
-- "am I onboarded?" gate.
-- =====================================================================

alter table public.users
  add column if not exists display_name     text,
  add column if not exists primary_language text,
  add column if not exists german_level     text,
  add column if not exists onboarded_at     timestamptz;

create index if not exists users_onboarded_idx on public.users (onboarded_at) where onboarded_at is not null;

-- RLS: allow users to SELECT their own row (needed for onboarded check
-- without an extra /api/ round-trip). Writes stay service-role only.
drop policy if exists "users_can_read_own_profile" on public.users;
create policy "users_can_read_own_profile" on public.users
  for select
  using (auth.uid() = auth_user_id);

-- Extend the signup_metrics view with an onboarded count.
-- NOTE: we drop then re-create because the new column ordering conflicts
-- with the previous view definition (Postgres create-or-replace can only
-- add columns at the end, not rename or reorder them).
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
                   and first_use_at   >= now() - interval '4 days')  as signups_last_4d
from public.users;
