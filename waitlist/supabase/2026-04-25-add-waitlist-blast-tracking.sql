-- =====================================================================
-- Kaya — waitlist blast dedupe tracking.
-- Adds a nullable timestamp so the blast endpoint can skip already-emailed
-- rows if re-fired. Also prevents accidental double-sends if the CLI call
-- is repeated.
-- =====================================================================

alter table public.waitlist
  add column if not exists blast_sent_at timestamptz;

create index if not exists waitlist_blast_pending_idx
  on public.waitlist (id)
  where blast_sent_at is null and unsubscribed_at is null;
