-- =====================================================================
-- Kaya — event_insert_errors: best-effort capture of telemetry insert
-- failures.
--
-- Why this exists: every telemetry endpoint (/api/signin-event,
-- /api/telemetry, /api/ui-event) is best-effort — it always returns 202
-- so the client never sees a hiccup. Before this table the failure path
-- silently console.errored and disappeared. Now we write the failure
-- here so it shows up in pipeline_health and gives the founder one place
-- to see "something is broken."
--
-- Writes go through the service role from
-- waitlist/api/_lib/event-insert-error.js (logInsertError helper).
-- The helper itself is best-effort — if writing here fails we just
-- console.error and move on (avoids infinite logging loops).
-- =====================================================================

create table if not exists public.event_insert_errors (
  id            bigserial    primary key,
  source        text         not null,        -- e.g. 'signin_events' | 'translation_events' | 'ui_events'
  error_message text         not null,
  error_payload jsonb,                        -- the original payload that failed (PII not scrubbed — review before opt-in content capture)
  created_at    timestamptz  not null default now()
);

create index if not exists event_insert_errors_source_time_idx
  on public.event_insert_errors (source, created_at desc);

alter table public.event_insert_errors enable row level security;
-- No policies → default deny. Writes go through the service role only.
-- Reads via Supabase SQL editor (service role bypasses RLS).

comment on table public.event_insert_errors is
  'Best-effort log of telemetry insert failures. Written via /api/_lib/event-insert-error.js from each best-effort endpoint when its primary insert fails. Surfaced through public.pipeline_health (any non-zero count in last 24h flips a source to red).';
