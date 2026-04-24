-- =====================================================================
-- Kaya — welcome email idempotency.
-- When a user triggers their first successful translation, we fire a
-- welcome email via Resend. This column is the one-email-per-user guard.
-- Set with a CAS pattern (PATCH … WHERE welcome_email_sent_at IS NULL)
-- so concurrent first-translation calls don't double-send.
-- =====================================================================

alter table public.users
  add column if not exists welcome_email_sent_at timestamptz;

create index if not exists users_welcome_sent_idx
  on public.users (welcome_email_sent_at)
  where welcome_email_sent_at is not null;
