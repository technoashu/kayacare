# Kaya — telemetry scoping (build brief)

> Scoping doc for the telemetry build that powers the founder report.
> Pairs with: `PROJECT.md` (master), `TELEMETRY.md` (live state — update after build), `CLAUDE.md` (engineering process).
> Last updated: 2026-04-25

---

## why this exists

The founder report (5 headlines + 5 key signals + browseable bottom layer) needs telemetry that doesn't exist yet. Roughly a third of the metrics are queryable today; the rest are blocked on:

1. `translation_events` table + `/api/telemetry` endpoint (designed in `TELEMETRY.md` §6, not built)
2. UI emitter events for friction + silent-demand signals (never designed)
3. Per-user-per-day activity rollup (depends on #1)
4. Pipeline health monitoring (new — not in scope of `TELEMETRY.md` today)

This doc is the build brief. Once shipped, fold the new event categories into `TELEMETRY.md` and archive this file.

---

## decisions locked (do not re-litigate)

- **Headlines:** activation rate · fade count · trust gap (3a, with 3b repeat-within-30s in middle as provisional) · paid conversion velocity · momentum today (activations + returners).
- **Three-layer report:** top (5 headlines + drill-downs) · middle (5 key signals) · bottom (remainder). Each metric lives in exactly one home.
- **Min-data thresholds:** every headline + drill-down reads "n/a — needs ≥X" instead of misleading 0.
- **Translations-before-paid threshold:** 10 (guess, tune at 4 weeks).
- **`anon_session_id`:** issued on landing page (cookie). Persists across pre-auth + post-auth.
- **Pipeline health alerting:** report-only at POC. On-demand SQL (`select * from pipeline_health`) for status. No external alerting until DAU > 100.
- **Confidence-honesty principle:** every event field that could be null says so explicitly (`pending` · `unavailable` · `deferred`).

---

## inventory: every metric → data dependency → status

**top headlines**

| metric | needs | status |
|---|---|---|
| 1. activation rate | `users.created_at` + `first_use_at` | ✅ ready |
| ↳ 1.1 hand-raisers no account | `waitlist` ⋈ `users` on email | ✅ ready |
| ↳ 1.2 signed up never translated | `users` where `first_use_at is null` | ✅ ready |
| 2. fade count | per-user-per-day activity timeline | ❌ blocked — needs `translation_events` |
| ↳ 4.1 transitions / 4.2 "what flipped" | last translation + engine + confidence + tts status per user | ❌ blocked |
| ↳ 3.5 paid-quiet pinned | `paid_at` + activity timeline | ❌ blocked |
| 3a. trust gap | translation_events with thumbs + confidence_tier | ❌ blocked |
| ↳ top 5 phrases / engine breakdown / tier breakdown | translation_events | ❌ blocked |
| 4. paid conversion velocity | `paid_at` + translations-count-per-user | 🟡 partial — count is missing |
| ↳ 1.5 new paid 24h | `users.paid_at` | ✅ ready |
| ↳ 2.6 voice-meter >75% | `users.voice_minutes_used` | ✅ ready |
| ↳ should-have-paid | translations count per user | ❌ blocked |
| ↳ 1.6 unmatched paddle | `unmatched_transactions` view | ✅ ready |
| 5. momentum today | activations + returners | 🟡 activations ready; returners blocked |

**middle**

| metric | needs | status |
|---|---|---|
| 1.7 waitlist un-whitelisted | `waitlist` + `users.whitelisted_at` | ✅ ready |
| 2.4 practice top stalled cards | `practice_attempts.verdict` | ✅ ready |
| 3.1 "coming soon" language taps | new event: `language_picker_tapped` | ❌ |
| 3.2 features hovered no complete | `consent_started/submitted`, `pricing_viewed`, practice session events | ❌ all 3 missing |
| 3b. repeat-within-30s | translation_events + input text hash | ❌ blocked |

**bottom**

| metric | needs | status |
|---|---|---|
| 1.3 onboarding skip | onboarding_viewed/skipped/completed events | ❌ |
| 1.4 ICP match % | `users.primary_language` + `german_level` | ✅ ready (2026-04-25) |
| 2.5 practice → translator carryover | per-user-per-day activity | ❌ blocked |
| 3.3 copy vs hear-it ratio | `output_copied` + `output_played` events | ❌ |
| 3.4 share-intent proxy | translation_events + session_end | ❌ blocked + speculative |
| 4.3 never-started by days | subset of 1.2 | ✅ ready |

**Summary:** ~9 metrics ready · 2 partial · 11 blocked, mostly on `translation_events`.

---

## build slices (parallel agents, per `CLAUDE.md` engineering process)

### Slice A — `translation_events` + `/api/telemetry` + thumbs UI

**Files touched**
- `waitlist/supabase/2026-04-26-01-add-translation-events.sql` *(new)*
- `waitlist/api/telemetry.js` *(new)*
- `waitlist/api/translate.js` *(modify — return `event_id`)*
- `waitlist/api/voice-translate.js` *(modify — return `event_id`)*
- `app/translator/index.html` + `app/translator/translator.js` *(modify — emit on translate, thumbs, copy, played)*
- `TELEMETRY.md` *(update §6 — status to ✅, add new fields)*

**Schema**

```sql
create type public.translation_event_type as enum (
  'translated',
  'thumbs_up',
  'thumbs_down',
  'copied',
  'played',
  'shared'
);

create type public.confidence_tier_enum as enum (
  'confident', 'likely', 'uncertain',
  'pending', 'unavailable', 'deferred'   -- honesty states per principle
);

create table public.translation_events (
  id                          bigserial primary key,
  event_id                    uuid not null default gen_random_uuid(),
  parent_event_id             uuid,                                    -- non-null for thumbs/copied/played/shared
  auth_user_id                uuid references public.users(auth_user_id),
  anon_session_id             uuid not null,
  event_type                  public.translation_event_type not null,

  -- Shape-only fields, present only when event_type = 'translated'
  engine                      text,                                    -- gemini | groq_llama | mymemory | helsinki
  confidence_tier             public.confidence_tier_enum,
  back_translation_divergence real,                                    -- 0–1, nullable
  glossary_hit_count          int,
  input_lang                  text,                                    -- BCP-47 (de, en, ...)
  output_lang                 text,
  duration_ms                 int,
  input_text_hash             text,                                    -- sha256 hex of input; no content stored

  -- TTS state on the originating translation
  tts_used                    boolean,                                 -- true if user clicked play
  tts_failed                  boolean,                                 -- true if play attempted and engine errored

  created_at                  timestamptz default now() not null
);

create index translation_events_user_time_idx
  on public.translation_events (auth_user_id, created_at desc);
create index translation_events_session_time_idx
  on public.translation_events (anon_session_id, created_at desc);
create index translation_events_type_time_idx
  on public.translation_events (event_type, created_at desc);
create index translation_events_hash_idx
  on public.translation_events (input_text_hash, created_at desc)
  where event_type = 'translated';
create index translation_events_parent_idx
  on public.translation_events (parent_event_id)
  where parent_event_id is not null;

alter table public.translation_events enable row level security;
-- No anon policy = no anon access. Service-role bypasses RLS for inserts.
-- Reads via admin SQL editor only.
```

**Endpoint — `POST /api/telemetry`**

- Best-effort. Returns 202 within 100ms p95 on validation success, even if downstream insert fails (logs to `event_insert_errors` — see Slice C).
- Bearer optional. Allows anon emission keyed on `anon_session_id`.
- Body schema:
  ```json
  {
    "event_id": "uuid? (server generates if absent)",
    "parent_event_id": "uuid? (required for thumbs/copied/played/shared)",
    "anon_session_id": "uuid (required)",
    "event_type": "translated|thumbs_up|thumbs_down|copied|played|shared",
    "engine": "string?",
    "confidence_tier": "string?",
    "back_translation_divergence": "number?",
    "glossary_hit_count": "int?",
    "input_lang": "string?",
    "output_lang": "string?",
    "duration_ms": "int?",
    "input_text_hash": "string? (client-computed sha256)",
    "tts_used": "bool?",
    "tts_failed": "bool?"
  }
  ```
- Server derives `auth_user_id` from Bearer if present.
- If `event_type != 'translated'` and `parent_event_id` is missing → log to `event_insert_errors`, still return 202 to client.

**Acceptance criteria**

- `POST /api/telemetry` returns 202 in <100ms p95 with valid payload
- A `translated` event followed by a `thumbs_down` linked via `parent_event_id` round-trips correctly
- `EXPLAIN ANALYZE` confirms index hits for: events-by-user-7d, events-by-session-24h, find-translated-by-input-hash-30s
- Translator UI emits on every: translate complete, thumbs click, copy click, play click
- Existing translation latency unchanged (telemetry runs *after* the response is sent to client)
- Thumbs UI ships per `POC.md` checklist (separate UI work, called out here)

---

### Slice B — UI emitter events (`ui_events` table + `/api/ui-event`)

**Files touched**
- `waitlist/supabase/2026-04-26-02-add-ui-events.sql` *(new)*
- `waitlist/api/ui-event.js` *(new)*
- `waitlist/api/_lib/anon-session.js` *(new — cookie issuance helper)*
- `app/onboarding/index.html` *(modify)*
- `app/translator/index.html` *(modify — language picker emission)*
- `app/consent/index.html` *(modify)*
- `pricing.html` *(modify)*
- `index.html` *(modify — landing-page anon_session_id cookie issuance)*
- `TELEMETRY.md` *(add §7 — UI events family)*

**Schema**

```sql
create type public.ui_event_type as enum (
  'landing_visited',
  'onboarding_viewed',
  'onboarding_skipped',
  'onboarding_completed',
  'language_picker_opened',
  'language_picker_tapped',
  'pricing_viewed',
  'consent_started',
  'consent_submitted'
);

create table public.ui_events (
  id              bigserial primary key,
  event_id        uuid not null default gen_random_uuid(),
  auth_user_id    uuid references public.users(auth_user_id),
  anon_session_id uuid not null,
  event_type      public.ui_event_type not null,

  -- generic event-specific payload, kept small
  payload         jsonb,    -- e.g., {"selected_lang":"hi","is_supported":false}

  created_at      timestamptz default now() not null
);

create index ui_events_session_time_idx on public.ui_events (anon_session_id, created_at desc);
create index ui_events_type_time_idx    on public.ui_events (event_type, created_at desc);
create index ui_events_user_time_idx    on public.ui_events (auth_user_id, created_at desc)
  where auth_user_id is not null;

alter table public.ui_events enable row level security;
```

**Endpoint — `POST /api/ui-event`**

- Best-effort. 202 always (even on validation failure — log to `event_insert_errors`).
- Body: `{ event_type, payload?, anon_session_id }`
- Bearer optional. Server derives `auth_user_id` if present.

**`anon_session_id` lifecycle (set on landing)**

- On first visit to `kayacare.app/`, server reads cookie `kaya_anon_session_id`.
- If absent: server-generates UUIDv4, sets cookie:
  - `Path=/` · `Max-Age=31536000` (1 year) · `SameSite=Lax` · `Secure` · *not* HttpOnly (client JS reads it for emission).
- Persists pre-auth and post-auth — same cookie even after signin.
- Client emission helper: read cookie → attach to every `/api/telemetry` and `/api/ui-event` payload.
- Implementation: `waitlist/api/_lib/anon-session.js` exports `ensureAnonSessionId(req, headers)` which Vercel middleware uses on first request. Or: inline `<script>` in landing-page `<head>` that issues client-side and POSTs to a tiny `/api/anon-session` endpoint to write a server-readable cookie. *Builder picks one — simpler is better.*

**Event emission map**

| event | when fired | emitter | payload |
|---|---|---|---|
| `landing_visited` | `kayacare.app/` first paint | landing inline script | `{ referrer }` |
| `onboarding_viewed` | `/app/onboarding/` page load | onboarding script | `{}` |
| `onboarding_skipped` | navigate-away from `/app/onboarding/` without successful `/api/user-profile` | `beforeunload` + 30-min server-side fallback (cron or query-time inference) | `{ time_on_page_ms }` |
| `onboarding_completed` | successful 200 from `/api/user-profile` | onboarding script | `{}` |
| `language_picker_opened` | output language picker dropdown opened | translator script | `{}` |
| `language_picker_tapped` | language tapped in picker | translator script | `{ selected_lang, is_supported }` (`is_supported` = `selected_lang in ('en','de')`) |
| `pricing_viewed` | `/pricing.html` first paint | pricing script | `{ signed_in }` |
| `consent_started` | `/app/consent/` page load OR consent flow opened from dashboard | consent script | `{}` |
| `consent_submitted` | consent flow submit → success | consent script | `{}` |

**Acceptance criteria**

- `kaya_anon_session_id` cookie set on first visit to any kayacare.app page
- Cookie survives signup → signin → onboarding → translator (manual test, view in DevTools)
- All 9 event types emit at correct moments (verified via `select event_type, count(*) from ui_events group by 1`)
- `onboarding_skipped` fires when user leaves the page without submit (validate by abandoning onboarding manually + checking row appears within 30 min)
- `pricing_viewed` includes `auth_user_id` if signed in (so pricing→no-checkout cohort is computable)

---

### Slice C — derived views, `pipeline_health`, `event_insert_errors`

**Files touched**
- `waitlist/supabase/2026-04-26-03-add-event-insert-errors.sql` *(new)*
- `waitlist/supabase/2026-04-26-04-add-derived-views.sql` *(new)*
- `waitlist/supabase/2026-04-26-05-add-pipeline-health.sql` *(new)*
- `waitlist/api/signin-event.js` *(modify — write to `event_insert_errors` on insert failure instead of swallowing)*
- `waitlist/api/telemetry.js` *(modify — same)*
- `waitlist/api/ui-event.js` *(modify — same)*
- `TELEMETRY.md` *(add §8 — pipeline health, query patterns)*

**Schemas + views**

```sql
-- Insert-failure log: best-effort endpoints write here on error instead of swallowing.
create table public.event_insert_errors (
  id            bigserial primary key,
  source        text not null,                -- 'signin_events' | 'translation_events' | 'ui_events' | etc.
  error_message text not null,
  error_payload jsonb,
  created_at    timestamptz default now() not null
);

create index event_insert_errors_source_time_idx
  on public.event_insert_errors (source, created_at desc);

-- Per-user-per-day activity rollup. Foundation for fade, returners, lifecycle states.
create or replace view public.user_activity_by_day as
select
  auth_user_id,
  (created_at at time zone 'UTC')::date as activity_date,
  'translation' as activity_kind
from public.translation_events
where auth_user_id is not null and event_type = 'translated'
union all
select
  auth_user_id,
  (created_at at time zone 'UTC')::date,
  'practice'
from public.practice_attempts
where auth_user_id is not null;

-- Lifecycle state: powers fade count headline + state transitions.
-- States: never_started · trying · active · fading · lapsed · paid_quiet
create or replace view public.user_lifecycle_state as
with activity as (
  select
    auth_user_id,
    max(activity_date)                                              as last_active_date,
    count(distinct activity_date) filter (
      where activity_date >= (current_date - interval '7 days')::date
    )                                                               as active_days_7d
  from public.user_activity_by_day
  group by auth_user_id
)
select
  u.auth_user_id,
  u.created_at      as signup_at,
  u.first_use_at,
  u.paid_at,
  a.last_active_date,
  coalesce(a.active_days_7d, 0)  as active_days_7d,
  case
    when u.first_use_at is null
      then 'never_started'
    when u.paid_at is not null
      and (a.last_active_date is null
           or a.last_active_date < (current_date - interval '7 days')::date)
      then 'paid_quiet'
    when u.first_use_at >= (now() - interval '3 days')
      then 'trying'
    when coalesce(a.active_days_7d, 0) >= 2
      then 'active'
    when a.last_active_date >= (current_date - interval '3 days')::date
      then 'active'
    when a.last_active_date >= (current_date - interval '7 days')::date
      then 'fading'
    else 'lapsed'
  end as state
from public.users u
left join activity a on a.auth_user_id = u.auth_user_id;

-- Voice-meter warm prospects (drill-down for headline #4).
create or replace view public.voice_meter_warm as
select auth_user_id, voice_minutes_used, paid_at
from public.users
where voice_minutes_used >= 22.5  -- 75% of 30 min free tier (guess; tune)
  and paid_at is null;

-- Should-have-paid (drill-down for headline #4).
-- Threshold = 10 translations (locked starting value; tune at 4 weeks).
create or replace view public.should_have_paid as
select
  u.auth_user_id,
  count(te.id) filter (where te.event_type = 'translated') as translation_count
from public.users u
left join public.translation_events te on te.auth_user_id = u.auth_user_id
where u.paid_at is null
group by u.auth_user_id
having count(te.id) filter (where te.event_type = 'translated') >= 10;

-- Pipeline health — heartbeat per event source.
create or replace view public.pipeline_health as
with sources as (
  select 'signin_events'::text as source,
         (select max(created_at) from public.signin_events) as last_seen,
         (select count(*) from public.signin_events where created_at > now() - interval '24h') as count_24h,
         (select count(*) / 7.0 from public.signin_events where created_at > now() - interval '7 days') as avg_daily_7d,
         '4 hours'::interval as expected_max_gap
  union all
  select 'translation_events',
         (select max(created_at) from public.translation_events),
         (select count(*) from public.translation_events where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.translation_events where created_at > now() - interval '7 days'),
         '4 hours'::interval
  union all
  select 'practice_attempts',
         (select max(created_at) from public.practice_attempts),
         (select count(*) from public.practice_attempts where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.practice_attempts where created_at > now() - interval '7 days'),
         '24 hours'::interval
  union all
  select 'paddle_transactions',
         (select max(created_at) from public.paddle_transactions),
         (select count(*) from public.paddle_transactions where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.paddle_transactions where created_at > now() - interval '7 days'),
         '7 days'::interval
  union all
  select 'ui_events',
         (select max(created_at) from public.ui_events),
         (select count(*) from public.ui_events where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.ui_events where created_at > now() - interval '7 days'),
         '4 hours'::interval
  union all
  select 'users (signups)',
         (select max(created_at) from public.users),
         (select count(*) from public.users where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.users where created_at > now() - interval '7 days'),
         '24 hours'::interval
  union all
  select 'event_insert_errors',
         (select max(created_at) from public.event_insert_errors),
         (select count(*) from public.event_insert_errors where created_at > now() - interval '24h'),
         (select count(*) / 7.0 from public.event_insert_errors where created_at > now() - interval '7 days'),
         null::interval -- error log: any non-zero is the flag
)
select
  source,
  last_seen,
  count_24h,
  round(avg_daily_7d::numeric, 1) as avg_daily_7d,
  expected_max_gap,
  case
    when source = 'event_insert_errors'
      then case when count_24h > 0 then 'red' else 'green' end
    when last_seen is null
      then 'unknown'
    when expected_max_gap is not null and (now() - last_seen) > expected_max_gap
      then 'red'
    when avg_daily_7d > 0 and count_24h < 0.5 * avg_daily_7d
      then 'yellow'
    when avg_daily_7d > 0 and count_24h > 5 * avg_daily_7d
      then 'yellow'
    else 'green'
  end as flag
from sources;
```

**Acceptance criteria**

- `select * from public.pipeline_health;` returns one row per source with `flag in ('green','yellow','red','unknown')`
- `user_lifecycle_state` returns correct state for staged test users covering all 6 states (never_started, trying, active, fading, lapsed, paid_quiet)
- A deliberately-broken `/api/telemetry` call writes a row to `event_insert_errors` and turns that source's `flag` to `red`
- `should_have_paid` view returns the right cohort on staged data (3 users with translation_count = 12 each, no `paid_at`)
- `voice_meter_warm` view returns the right cohort for `voice_minutes_used in [22.5, 30)` and `paid_at is null`

---

### Slice D — ICP query helper + onboarding-skip instrumentation

This is the smallest slice but unblocks 1.3 + 1.4. Could merge into Slice B's onboarding work; kept separate so the ICP definition has a clear home.

**Files touched**
- `waitlist/api/_lib/icp.js` *(new — exports the ICP language set + match helper)*
- `app/onboarding/index.html` + onboarding script *(modify — emit events; covered by Slice B file list, this slice owns the skip-detection logic specifically)*

**ICP definition (locked — change requires re-running 1.4 over historical data)**

```js
// waitlist/api/_lib/icp.js
//
// ICP = migrant caregivers in Germany. Languages indicating a non-native-German
// background, mapped from the persona definition in PROJECT.md.

export const ICP_PRIMARY_LANGUAGES = new Set([
  // South Asia
  'hi', 'ta', 'te', 'ml', 'kn', 'mr', 'bn', 'ur', 'gu', 'pa', 'as', 'mni', 'ne',
  // SE Asia (Filipino especially per persona)
  'tl', 'ceb', 'ilo', 'vi', 'id', 'th',
  // Arabic / MENA
  'ar', 'fa', 'tr',
  // Africa (Swahili)
  'sw',
  // Eastern Europe
  'pl', 'hu', 'ro', 'uk', 'ru', 'bg',
  // Latin America / Iberia
  'es', 'pt', 'pt-BR',
]);

// ICP German levels = A1–B2 ≈ beginner | daily | medical.
// 'confident' = the safety-check crowd (above ICP). 'skip' = unknown.
export const ICP_GERMAN_LEVELS = new Set(['beginner', 'daily', 'medical']);

export function isICP({ primary_language, german_level }) {
  return ICP_PRIMARY_LANGUAGES.has(primary_language)
      && ICP_GERMAN_LEVELS.has(german_level);
}
```

**1.4 ICP match query (bottom-layer reference)**

```sql
-- ICP match % among users who completed the onboarding profile.
-- Skipped users (primary_language is null) are excluded from denominator.
select
  count(*) filter (where primary_language is not null) as profiles_filled,
  count(*) filter (
    where primary_language in (
      'hi','ta','te','ml','kn','mr','bn','ur','gu','pa','as','mni','ne',
      'tl','ceb','ilo','vi','id','th',
      'ar','fa','tr',
      'sw',
      'pl','hu','ro','uk','ru','bg',
      'es','pt','pt-BR'
    )
    and german_level in ('beginner','daily','medical')
  ) as icp_match,
  round(
    100.0 * count(*) filter (
      where primary_language in (
        'hi','ta','te','ml','kn','mr','bn','ur','gu','pa','as','mni','ne',
        'tl','ceb','ilo','vi','id','th',
        'ar','fa','tr',
        'sw',
        'pl','hu','ro','uk','ru','bg',
        'es','pt','pt-BR'
      )
      and german_level in ('beginner','daily','medical')
    )::numeric / nullif(count(*) filter (where primary_language is not null), 0),
    1
  ) as icp_match_pct
from public.users
where created_at > now() - interval '30 days';   -- last-30d cohort; adjust to taste
```

**Onboarding-skip detection logic**

Two emission paths, fire whichever wins:
1. **Client-side, fast path:** `beforeunload` or `pagehide` handler on `/app/onboarding/` posts `onboarding_skipped` if no `onboarding_completed` was emitted earlier in the page lifetime.
2. **Server-side, fallback:** a daily cron query identifies users who emitted `onboarding_viewed` ≥30 minutes ago without an `onboarding_completed` and inserts a `onboarding_skipped` row (idempotent — only insert if no skip already present for that session).

Both paths are needed because `beforeunload` is unreliable on mobile (especially when the tab is backgrounded). Fallback path closes the gap.

**Acceptance criteria**

- ICP match query returns a number for `users` with at least one completed-profile row
- Skip event fires within 30 min of abandonment (manual test: open `/app/onboarding/`, navigate away without submitting, verify row appears within 30 min)
- `select count(*) from ui_events where event_type = 'onboarding_skipped'` is non-zero after staged abandonment

---

## pipeline health — operational details

- **Where to read:** `select * from public.pipeline_health;`
- **How it surfaces:** top of the founder report, hidden when all rows are green.
- **What "red" triggers:** the report header turns red and lists the unhealthy sources. No external alert at POC.
- **On-demand query:** any time, founder can run the SQL one-liner to see status. No scheduled push.
- **Why this is enough at POC:** ~15 users today, founder reads the report daily, latency-to-detect ≈ 24h. Acceptable. Revisit when DAU > 100.

---

## new feature → telemetry process (new rule for `CLAUDE.md`)

Add this section to `CLAUDE.md` (project) under *engineering process*:

> **Every feature scoping doc must include a Telemetry section before merge.**
>
> The section lists, for each new user-facing surface or action:
>
> | event_name | when fired | payload | retention | powers report metric |
> |---|---|---|---|---|
> | … | … | … | metadata-only / opt-in content | (e.g., headline #4 paid velocity / "ad-hoc reference only") |
>
> **Pre-merge checklist:**
> - [ ] Telemetry section filled
> - [ ] New events documented in `TELEMETRY.md`
> - [ ] New event source registered in `pipeline_health` view
> - [ ] First event firing verified in dev/staging (not just "endpoint returns 202")
>
> If a feature reuses an existing event, say so explicitly — don't silently rely on it.

---

## what stays open / will be flagged in the report itself

These are honest gaps, surfaced *in the report* so the founder isn't reading dressed-up "we don't know":

- **All min-data thresholds** (10 signups, 5 active, 50 translations, 3 paid, 10 translations-before-paid, 20 language taps, etc.) are guesses. Tune at 4 weeks of real data, then revise this doc + the report.
- **`repeat_within_30s` as a distrust signal** is unproven. Lives in middle layer as provisional. 4-week observation window before promote-or-cut.
- **`share_intent_proxy`** (3.4) is speculative. Stays in bottom layer marked as such until a real share button ships and provides ground truth.
- **Onboarding-skip detection** has a 30-min latency by design (server-side fallback). For a faster signal, add page-lifetime tracking — defer until needed.

---

## next steps (per `CLAUDE.md` engineering process)

1. Founder reviews this doc, sign-off or revise.
2. Spawn 3 parallel build agents:
   - **Agent A** — Slice A (translation_events + telemetry endpoint + thumbs UI)
   - **Agent B** — Slices B + D (UI events + onboarding instrumentation + ICP helper)
   - **Agent C** — Slice C (views + pipeline_health + insert-error capture)
3. Spawn 3 parallel review agents after builds return.
4. Fix findings, second review pass, ship.
5. Fold new event categories into `TELEMETRY.md`. Archive this file.
6. Run the report against real data. Tune thresholds at 4 weeks.
