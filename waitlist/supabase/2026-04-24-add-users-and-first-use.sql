-- =====================================================================
-- Kaya — users + first-use-event tracking for signup counting.
--
-- Signup definition (per GrowthX rubric): email + first-use event.
--   - Email is captured when the user completes Supabase OTP sign-in
--     (automatically by a trigger on auth.users).
--   - First-use event is recorded server-side on the first successful
--     translation — we update public.users.first_use_at from the
--     /api/voice-translate endpoint using the user's JWT.
--
-- A signup for submission purposes = row in public.users where
-- first_use_at is not null.
-- =====================================================================

-- 1) App-level users table, linked to Supabase Auth
create table if not exists public.users (
  id             bigserial      primary key,
  auth_user_id   uuid           not null unique references auth.users(id) on delete cascade,
  email          text           not null unique,
  created_at     timestamptz    not null default now(),
  first_use_at   timestamptz,                   -- null until first successful translation
  first_use_type text,                          -- 'translation' | 'practice' (future)
  source         text           not null default 'otp_signin'
);

create index if not exists users_first_use_idx on public.users (first_use_at) where first_use_at is not null;
create index if not exists users_created_idx   on public.users (created_at desc);

alter table public.users enable row level security;
-- No policies added → default deny for anon/authenticated clients.
-- All writes go through /api routes using the service-role key.

comment on table public.users is
  'App-level user records, linked to auth.users. Populated by trigger on signup, first_use_at set by /api/voice-translate on first successful translation.';

-- 2) Trigger: auto-insert public.users row when a new auth.users row is created
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (auth_user_id, email)
  values (new.id, new.email)
  on conflict (auth_user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 3) Convenience view for submission metrics
create or replace view public.signup_metrics as
select
  count(*)                                                           as total_users,
  count(*) filter (where first_use_at is not null)                   as signups_with_first_use,
  count(*) filter (where created_at >= now() - interval '4 days')    as users_last_4d,
  count(*) filter (where first_use_at is not null
                   and first_use_at >= now() - interval '4 days')    as signups_last_4d
from public.users;

comment on view public.signup_metrics is
  'Aggregate counts for GrowthX submission. Query: select * from public.signup_metrics;';
