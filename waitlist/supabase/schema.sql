-- =====================================================================
-- Kaya waitlist — full schema (current state).
-- For new Supabase projects, run this once in the SQL Editor.
-- For existing projects, see the dated migration files instead.
-- =====================================================================

create table if not exists public.waitlist (
  id                bigserial      primary key,
  created_at        timestamptz    not null default now(),
  name              text           not null,
  email             text           not null,
  phone             text           not null,
  phone_country     text           not null,
  language          text           not null,
  hopes             text,
  consent           boolean        not null default false,
  -- light metadata for anti-abuse / attribution
  ip_hash           text,
  user_agent        text,
  source            text,
  -- unsubscribe plumbing (per-user random token)
  unsubscribe_token text           not null default gen_random_uuid()::text,
  unsubscribed_at   timestamptz
);

-- Indexes for common queries
create index        if not exists waitlist_created_idx    on public.waitlist (created_at desc);
create index        if not exists waitlist_country_idx    on public.waitlist (phone_country);
create index        if not exists waitlist_language_idx   on public.waitlist (language);
create unique index if not exists waitlist_email_unique   on public.waitlist (lower(email));
create unique index if not exists waitlist_unsub_token_idx on public.waitlist(unsubscribe_token);
create index        if not exists waitlist_active_idx     on public.waitlist(id)
                                  where unsubscribed_at is null;

-- RLS default-deny. All writes use the service-role key from /api routes.
alter table public.waitlist enable row level security;

comment on table public.waitlist is
  'Kaya early-access waitlist signups. Written by /api/waitlist Vercel function via service-role key.';
