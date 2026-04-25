-- =====================================================================
-- Kaya — translation events (Slice A of the telemetry pipeline).
--
-- Per `TELEMETRY-SCOPING.md` Slice A and `PIPELINE.md` confidence-honesty
-- principle. Powers fade count, trust gap, repeat-within-30s, paid-velocity
-- drill-downs, and the share-intent proxy. Reads through admin SQL editor
-- only — service role bypasses RLS for inserts via /api/telemetry.
--
-- Two enums (translation_event_type + confidence_tier_enum), one append-only
-- table, five indexes (one per query path the founder report runs), and RLS
-- with no policies (default-deny) so anon and authenticated clients cannot
-- read or write directly.
--
-- The honesty states on confidence_tier_enum (`pending`, `unavailable`,
-- `deferred`) are intentional: every signal that *could* be null says so
-- explicitly. Never store NULL when "we don't know yet" or "engine didn't
-- return one" is the actual truth.
-- =====================================================================

-- 1) Enums
do $$ begin
  if not exists (select 1 from pg_type where typname = 'translation_event_type') then
    create type public.translation_event_type as enum (
      'translated',
      'translation_failed',  -- emitted from /api/translate + /api/voice-translate when the engine cascade gives up; carries engine/duration but no confidence
      'thumbs_up',
      'thumbs_down',
      'copied',
      'played',
      'shared'
    );
  end if;
end $$;

-- Idempotent forward-compat: older deployments created the enum without
-- 'translation_failed'. `add value if not exists` is safe to re-run on
-- existing databases without dropping/recreating the type.
alter type public.translation_event_type add value if not exists 'translation_failed';

do $$ begin
  if not exists (select 1 from pg_type where typname = 'confidence_tier_enum') then
    create type public.confidence_tier_enum as enum (
      -- LLM-reported tiers (see /app/translator/index.html confClass/confLabel)
      'confident',
      'likely',
      'uncertain',
      -- Honesty states per PIPELINE.md confidence-honesty principle.
      'pending',      -- check is queued / will run later
      'unavailable',  -- engine didn't return a score (e.g. MyMemory, Helsinki)
      'deferred'      -- we'll retroactively update once back-translation lands
    );
  end if;
end $$;

-- 2) Table
create table if not exists public.translation_events (
  id                          bigserial    primary key,
  event_id                    uuid         not null default gen_random_uuid(),
  -- No FK by design — allows insert ordering races between primary translate
  -- and follow-up events (thumbs/copy/play). Skewed aggregations on bogus
  -- parent_event_id is acceptable cost; document for query writers.
  parent_event_id             uuid,                                            -- non-null for thumbs/copied/played/shared
  auth_user_id                uuid         references public.users(auth_user_id) on delete set null,
  anon_session_id             uuid         not null,
  event_type                  public.translation_event_type not null,

  -- Shape-only fields, present only when event_type = 'translated'
  engine                      text,                                            -- gemini | groq_llama | mymemory | helsinki | groq-whisper+...
  confidence_tier             public.confidence_tier_enum,
  back_translation_divergence real,                                            -- 0–1, nullable; null = back-translation not run yet
  glossary_hit_count          int,
  input_lang                  text,                                            -- BCP-47 (de, en, ...)
  output_lang                 text,
  duration_ms                 int,
  input_text_hash             text,                                            -- sha256 hex of input; no content stored

  -- TTS state on the originating translation. tts_used flips to true when
  -- the user clicks Play; tts_failed flips to true if Play attempted and
  -- engine errored. Both null until the user actually interacts.
  tts_used                    boolean,
  tts_failed                  boolean,

  created_at                  timestamptz  not null default now()
);

-- 3) Indexes — one per query path used by the founder report.
--
--   * user_time_idx         → "events for user X in the last 7 days"   (fade count, paid-quiet)
--   * session_time_idx      → "events on session Y in the last 24h"    (anon→auth stitching, repeat-within-30s pre-auth)
--   * type_time_idx         → "all thumbs_down in the last 7 days"     (trust gap headline)
--   * hash_idx (partial)    → "find translated rows by input_text_hash" (repeat-within-30s)
--   * parent_idx (partial)  → "find follow-ups for a translation"      (thumbs/copy/play attribution)
create index if not exists translation_events_user_time_idx
  on public.translation_events (auth_user_id, created_at desc);

create index if not exists translation_events_session_time_idx
  on public.translation_events (anon_session_id, created_at desc);

create index if not exists translation_events_type_time_idx
  on public.translation_events (event_type, created_at desc);

-- Partial index: queries against this index MUST include
-- `event_type = 'translated'` predicate or the planner will skip it.
-- See TELEMETRY.md §6 for the canonical repeat-within-30s query.
create index if not exists translation_events_hash_idx
  on public.translation_events (input_text_hash, created_at desc)
  where event_type = 'translated';

create index if not exists translation_events_parent_idx
  on public.translation_events (parent_event_id)
  where parent_event_id is not null;

-- 4) RLS — default-deny.
-- No anon/authenticated policy = no client read or write. Inserts come
-- from /api/telemetry via service role (bypasses RLS). Reads happen in
-- the Supabase SQL editor with service-role privileges.
alter table public.translation_events enable row level security;

comment on table public.translation_events is
  'Append-only translation telemetry. Writes via /api/telemetry using the service role; default-deny RLS. Metadata-only — no input/output text is stored, only sha256 of input as input_text_hash. event_id is returned to clients on translate so follow-up events (thumbs/copy/play) can link via parent_event_id.';
