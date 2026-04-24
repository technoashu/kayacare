-- =====================================================================
-- Kaya — auto-whitelist waitlist members on signup.
--
-- Waitlist members gave us their email via public.waitlist. When they
-- later create a proper auth account, they should land in public.users
-- with whitelisted_at already set — otherwise they bounce off the
-- "You're on the waitlist for Kaya" blocker even though they were the
-- *original* early-access signups.
--
-- Two changes here:
--   1. Update the handle_new_auth_user trigger to auto-set whitelisted_at
--      when the signing-up email matches a row in public.waitlist.
--   2. Backfill: any existing public.users row whose email matches a
--      waitlist entry gets whitelisted_at set to now().
--
-- Safe to run multiple times (idempotent). The trigger replacement is
-- drop+create; the backfill only touches rows where whitelisted_at is
-- still null, so re-running is a no-op after the first pass.
-- =====================================================================

-- 1) Updated trigger function: auto-whitelist on signup if email was on the waitlist
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_waitlisted boolean;
begin
  -- Case-insensitive match; waitlist stores lowercased emails but be defensive.
  select exists(
    select 1 from public.waitlist
    where lower(email) = lower(new.email)
      and unsubscribed_at is null  -- don't auto-whitelist someone who explicitly unsubscribed
  ) into is_waitlisted;

  insert into public.users (auth_user_id, email, whitelisted_at)
  values (
    new.id,
    new.email,
    case when is_waitlisted then now() else null end
  )
  on conflict (auth_user_id) do nothing;

  return new;
end;
$$;

-- Trigger itself is unchanged, just re-binding to ensure it points at the new function body.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 2) Backfill existing public.users rows
--    This catches waitlist members who already signed up before this trigger
--    change existed and hit the blocker.
update public.users u
set whitelisted_at = now()
where u.whitelisted_at is null
  and exists (
    select 1 from public.waitlist w
    where lower(w.email) = lower(u.email)
      and w.unsubscribed_at is null
  );
