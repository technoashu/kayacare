-- =====================================================================
-- Kaya — practice attempts log + per-user totals view.
--
-- Every time a caregiver finishes a practice card we record one row in
-- public.practice_attempts. Cards are identified by their string id
-- from /waitlist/app/practice/phrases.js (free text for now — if we
-- later move phrases into the DB we'll add an FK then).
--
-- Writes go through the service role (no /api route yet — the practice
-- page will call one in a later slice). RLS lets a signed-in user SELECT
-- their own rows so the client can render "today / lifetime" counters
-- directly via Supabase JS without a server round-trip.
-- =====================================================================

create table if not exists public.practice_attempts (
  id            bigserial     primary key,
  auth_user_id  uuid          not null references auth.users(id) on delete cascade,
  card_id       text          not null,
  score         int           null          check (score is null or score between 0 and 100),
  verdict       text          not null      check (verdict in ('correct', 'close', 'partial', 'wrong', 'skipped', 'unscored')),
  created_at    timestamptz   not null default now()
);

create index if not exists practice_attempts_user_created_idx
  on public.practice_attempts (auth_user_id, created_at desc);

alter table public.practice_attempts enable row level security;

-- SELECT policy: a user can read their own attempts.
drop policy if exists "practice_attempts_read_own" on public.practice_attempts;
create policy "practice_attempts_read_own" on public.practice_attempts
  for select
  using (auth.uid() = auth_user_id);
-- No INSERT/UPDATE/DELETE policies → writes must go through the service role.

comment on table public.practice_attempts is
  'One row per practice-card attempt. Writes come from a server route using the service role; SELECT is allowed on own rows so the client can aggregate totals.';

-- Per-user totals view. Grouped by auth_user_id so a client can filter
-- by its own id. Drop-then-create for idempotency (matches established
-- pattern).
drop view if exists public.practice_totals;
create view public.practice_totals with (security_invoker = true) as
select
  auth_user_id,
  coalesce(sum(score) filter (where created_at::date = current_date), 0)::int as today_total,
  count(*) filter (where created_at::date = current_date)::int                 as today_cards,
  coalesce(sum(score), 0)::bigint                                              as lifetime_total,
  count(*)::bigint                                                             as lifetime_cards
from public.practice_attempts
group by auth_user_id;

comment on view public.practice_totals is
  'Per-user practice score totals: today vs lifetime. Readable by the owning user via the practice_attempts RLS SELECT policy.';
