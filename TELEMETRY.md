# Kaya — telemetry

> Every signal we record about how Kaya is being used, what's live vs. planned, and the SQL to query it.
> Paired with `API.md` (endpoint reference), `POC.md` (scope), and the Supabase schema in `waitlist/supabase/*.sql`.
> Last updated: 2026-04-25

---

## principles

- **Metadata-only by default.** Events carry shape, not content. No translation text, no transcription text, no patient nickname.
- **Content capture is opt-in.** A "help improve Kaya" toggle (default OFF) will unlock full transcription + translation capture for the opted-in user only. Used to grow the glossary and catch systematic failure modes. *Not yet built.*
- **Retention.** Metadata events: 180 days. Opt-in content events: 365 days. User-initiated deletion via account settings (GDPR right to erasure) wipes both.
- **Confidence honesty.** If a quality signal can't be produced (offline, rate-limited, engine crash), the UI *says so* instead of silently rendering without a badge. States: `pending` (check will run later), `unavailable` (engine didn't return a score), `deferred` (we'll retroactively update).
- **Queryable from day one.** No dashboard in POC — everything lands in Supabase tables and views. `select` queries in the SQL editor answer "what's our signup funnel this week" in one line.

---

## categories

### 1. auth + signup funnel

**Table:** `public.signin_events`
**Endpoint:** `POST /api/signin-event` (best-effort; client always sees 202)
**View:** `public.signin_funnel` — drop-off rates per step

**Event types (enum `event_type`):**

| event | fired when | where in client |
|---|---|---|
| `signup_email_submitted` | user clicks "Create account" | `/app/signup/` |
| `signup_password_set` | `signUp()` resolved without error | `/app/signup/` |
| `signup_email_verified` | OTP verified *or* auto-confirm session landed | `/app/signup/` |
| `signin_attempted` | user submitted signin form | `/app/signin/` |
| `signin_succeeded` | Supabase returned session | `/app/signin/` |
| `signin_failed` | Supabase returned error | `/app/signin/` |
| `forgot_password_requested` | user clicked "Send reset link" | `/app/forgot-password/` |
| `forgot_password_completed` | new password set via recovery link | `/app/forgot-password/` |

**Row columns:** `id, created_at, anon_session_id, auth_user_id, event_type, failure_reason`. Failure reasons are PII-scrubbed server-side (email-like substrings replaced with `[email]`).

**Status:** ✅ live.

---

### 2. signup metrics (passive columns on `public.users`)

Not events — state columns the server updates once per user.

| column | set when | used for |
|---|---|---|
| `first_use_at` | first successful `/api/translate` or `/api/voice-translate` | "have they actually tried it" metric; powers `signup_metrics` view |
| `first_use_type` | same moment | `text` vs `voice` breakdown |
| `welcome_email_sent_at` | `/api/signup-complete` wins the CAS (right after verify) | dedupe guard; also used as proxy for "welcomed users" |
| `onboarded_at` | `/api/user-profile` accepted | onboarding completion rate |
| `whitelisted_at` | SQL admin action *or* auto-trigger on waitlist match | access gate |
| `paid_at` | `/api/paddle-webhook` matched transaction to user email | conversion |
| `voice_minutes_used` | accumulated in `/api/voice-translate` via `trackVoiceMinutes()` | free-tier meter (30 min/mo) |

**View:** `public.signup_metrics` — total users + signups-with-first-use, lifetime and last-4-days.

**Status:** ✅ live.

---

### 3. practice attempts

**Table:** `public.practice_attempts`
**Endpoint:** `POST /api/practice-record` (Bearer required; unlike signin-event this one must land)
**View:** `public.practice_totals` — today + lifetime totals per user (RLS-scoped, `security_invoker = true`)

**Row columns:** `id, auth_user_id, card_id, score (0–10 scale), verdict, created_at`

**Verdicts (enum):** `correct | close | partial | wrong | skipped | unscored`.

**Status:** ✅ live.

---

### 4. payments

**Table:** `public.paddle_transactions`
**Endpoint:** `POST /api/paddle-webhook` (HMAC-SHA256 signed)
**Idempotency:** `event_id UNIQUE` + PostgREST `prefer: resolution=ignore-duplicates` — Paddle retries are safe.

**Views:**
- `public.paid_users` — rows where `paid_at IS NOT NULL`
- `public.unmatched_transactions` — Paddle payments where the customer email doesn't match any `public.users` row (manual reconciliation surface)

**What we log per event:** `event_id, event_type, customer_id, customer_email, transaction_id, price_id, amount, currency, status, paid_at, matched_user_id, raw_payload`. The full raw payload is kept so any after-the-fact reconciliation is possible.

**Status:** ✅ live.

---

### 5. waitlist + blast lifecycle

**Table:** `public.waitlist`
**Endpoints:** `POST /api/waitlist` (signup), `GET /api/unsubscribe?token=…` (one-click), `POST /api/admin-blast-waitlist` (founder-only batch)

**State columns:**
- `unsubscribed_at` — one-click unsubscribe timestamp; filtered out of all future blasts
- `blast_sent_at` — idempotency marker for the one-off launch blast. Re-running the endpoint skips anyone where this is set
- `unsubscribe_token` — UUID used as the token on unsubscribe links

**Status:** ✅ live. Partial index on `blast_sent_at IS NOT NULL` for fast resend-check.

---

### 6. translation quality events — live

Per-translation telemetry, shipped 2026-04-26 as Slice A of the founder-report build (`TELEMETRY-SCOPING.md`). Every translate + voice-translate now returns an `event_id`; the client uses it as `parent_event_id` for follow-up signals (thumbs / copy / play).

**Table:** `public.translation_events`
**Endpoint:** `POST /api/telemetry` (best-effort 202; Bearer optional)
**Migration:** `waitlist/supabase/2026-04-26-01-add-translation-events.sql`

**Event types (enum `translation_event_type`):** `translated | thumbs_up | thumbs_down | copied | played | shared`. Only `translated` carries the shape fields (engine, confidence, etc.); follow-ups are linked to the `translated` row via `parent_event_id`.

**Confidence honesty (enum `confidence_tier_enum`):** in addition to the LLM-mapped tiers `confident | likely | uncertain`, the column accepts three explicit *honesty states* — never NULL when one of these is the truth:

| state | meaning |
|---|---|
| `pending` | check is queued; we'll know later (e.g. back-translation hasn't run yet) |
| `unavailable` | engine never returns a confidence (MyMemory, Helsinki). Stamped at insert. |
| `deferred` | row will be retroactively updated once a delayed signal arrives |

**Row columns:**

| column | notes |
|---|---|
| `id`, `event_id`, `parent_event_id`, `auth_user_id`, `anon_session_id`, `event_type`, `created_at` | core |
| `engine` | `gemini` / `groq` / `mymemory` / `helsinki` / `groq-whisper+gemini` (cascade composite) |
| `confidence_tier` | enum above |
| `back_translation_divergence` | 0–1, nullable; null means the check hasn't been run yet (paired with `pending` tier) |
| `glossary_hit_count` | substring-count of `_lib/translate-prompt.js` GLOSSARY against input text |
| `input_lang`, `output_lang` | BCP-47 (`de`, `en`); `input_lang` null when source was `auto` |
| `duration_ms` | server-measured cascade duration |
| `input_text_hash` | sha256 hex of input. **No content is stored** — the hash powers the repeat-within-30s middle-layer signal without retaining text. |
| `tts_used`, `tts_failed` | nullable; flip on the originating row when the user clicks Play (`tts_used=true`); `tts_failed` lights up if Play attempted and engine errored. Both stay null until the user actually interacts. |

**Indexes:** `(auth_user_id, created_at desc)`, `(anon_session_id, created_at desc)`, `(event_type, created_at desc)`, `(input_text_hash, created_at desc) where event_type='translated'`, `(parent_event_id) where parent_event_id is not null`. One per query path used by the founder report.

The `input_text_hash` index is **partial** — queries must include the `event_type = 'translated'` predicate or the planner will skip it. Canonical repeat-within-30s detection:

```sql
-- repeat-within-30s rate (last 7 days). Same input_text_hash from the
-- same session within 30 seconds = caregiver retry → distrust signal.
select count(*) filter (where prev_at is not null) * 1.0 / count(*) as repeat_rate
from (
  select created_at,
         lag(created_at) over (
           partition by anon_session_id, input_text_hash
           order by created_at
         ) as prev_at
  from public.translation_events
  where event_type = 'translated'                                -- index predicate
    and created_at > now() - interval '7 days'
) t
where prev_at is null or created_at - prev_at < interval '30 seconds';
```

**Flow:** server inserts the `translated` row via `ctx.waitUntil` after the response is sent (translation latency unchanged — see Vercel gotcha #18). Client emits `thumbs_up` / `thumbs_down` / `copied` / `played` from the translator page, each carrying `parent_event_id = event_id` so follow-ups link to the originating translation.

**RLS:** default-deny (no policies). Inserts go through `/api/telemetry` using the service role; reads happen in the Supabase SQL editor.

**Status:** ✅ live (2026-04-26).
- ✅ `public.translation_events` table + indexes + RLS
- ✅ `/api/translate.js` + `/api/voice-translate.js` return `event_id`
- ✅ `/api/telemetry.js` endpoint (best-effort 202, Bearer optional)
- ✅ Translator UI emits on translate / thumbs / copy / play / language picker
- ✅ Thumbs up/down UI + optional "what should it have said?" inline field on thumbs-down
- ⬜ "Help improve Kaya" opt-in toggle in settings (default OFF) — needed before we capture text content
- ⬜ Delete-my-data flow (GDPR)
- ⬜ Back-translation divergence check populating `back_translation_divergence` (today: column accepts the value, no engine writes it yet — `confidence_tier` stays at the LLM-mapped value, `pending` is reserved for when we wire the check)

Deferred beyond POC: weekly aggregation job, admin dashboard, auto-alerting. SQL-only for now.

---

### 7. UI events

**Table:** `public.ui_events`
**Endpoint:** `POST /api/ui-event` (best-effort; client always sees 202)
**View:** *(none — query directly)*

Append-only log of UI moments — landing visits, picker taps, page views, consent state, onboarding lifecycle. The join key is `anon_session_id`, set as a `kaya_anon_session_id` cookie on the first visit to any kayacare.app page (1-year `Max-Age`, `SameSite=Lax`, `Secure`, **not** `HttpOnly` — client JS reads it for emission). Same cookie persists pre-auth and post-auth, so a single funnel can be reconstructed without a separate identity service. When the emitting client has a Bearer token, the server resolves and stores `auth_user_id` alongside.

**Event types (enum `ui_event_type`):**

| event | fired when | where in client | payload |
|---|---|---|---|
| `landing_visited` | `kayacare.app/` first paint | inline `<script>` in `index.html` | `{ referrer }` |
| `onboarding_viewed` | `/app/onboarding/` page load | onboarding script | `null` |
| `onboarding_completed` | successful 200 from `/api/user-profile` (full or skip-form) | onboarding script | `null` or `{ partial: true }` |
| `onboarding_skipped` | navigate-away from `/app/onboarding/` without submitting; **also** server backfill via `public.backfill_onboarding_skips()` for sessions with `onboarding_viewed` ≥30 min ago and no completed | `pagehide`/`beforeunload` + SQL backfill | `{ time_on_page_ms }` or `{ source: "server_backfill_30min" }` |
| `pricing_viewed` | `/pricing.html` first paint | pricing inline script | `null` (server resolves `auth_user_id` from Bearer if signed in; cohort queries use `auth_user_id IS NOT NULL`) |
| `consent_started` | `/app/consent/` page load | consent script | `null` |
| `consent_submitted` | "Start session" click with form valid | consent script | `{ consent_type }` |
| `session_started` | `startSession()` succeeds on consent submit | consent script | `{ resumed: bool }` — `true` if consent form was opened from a dashboard resume tile (any pre-fill query param present, or `?resume=true`); `false` for brand-new patients. Drives the patient-as-homepage POC validation: ratio of `resumed=true` to total `session_started` events ≥30% over 1 week / 50 starts validates the redesign. |
| `patient_switch` | resume tile tapped while another session is already active (active is auto-closed before nav, no confirm modal at POC) | dashboard script | `{}` |

**Row columns:** `id, auth_user_id, anon_session_id, event_type, payload, created_at`.

**Indexes:** `(anon_session_id, created_at desc)` for funnel traces · `(event_type, created_at desc)` for per-event-type counts · `(auth_user_id, created_at desc) where auth_user_id is not null` for per-user post-auth funnels.

**Server-side onboarding-skip backfill:** SQL function `public.backfill_onboarding_skips()` is called ad-hoc from the SQL editor for now. It inserts `onboarding_skipped` rows (idempotent) for any session that emitted `onboarding_viewed` ≥30 min ago, has no `onboarding_completed`, and has no existing skip row. Cron-ize once cadence is known.

**Common queries:**
```sql
-- per-event-type counts in the last 7 days
select event_type, count(*) from public.ui_events
where created_at > now() - interval '7 days'
group by event_type order by count desc;

-- pricing → no-checkout cohort (signed-in users who viewed pricing but never paid)
select distinct ue.auth_user_id
from public.ui_events ue
join public.users u on u.auth_user_id = ue.auth_user_id
where ue.event_type = 'pricing_viewed'
  and u.paid_at is null;

-- onboarding skip rate (last 30d)
with funnel as (
  select anon_session_id,
         bool_or(event_type = 'onboarding_viewed')    as viewed,
         bool_or(event_type = 'onboarding_completed') as completed,
         bool_or(event_type = 'onboarding_skipped')   as skipped
  from public.ui_events
  where created_at > now() - interval '30 days'
  group by anon_session_id
)
select
  count(*) filter (where viewed)                          as viewed_n,
  count(*) filter (where viewed and completed)            as completed_n,
  count(*) filter (where viewed and skipped)              as skipped_n,
  count(*) filter (where viewed and not completed and not skipped) as unresolved_n
from funnel;

-- run the server-side skip backfill (ad-hoc)
select public.backfill_onboarding_skips();
```

**Status:** ✅ live (2026-04-26).

---

## founder-report layout + thresholds

Reference for how the live signals above get arranged into the daily founder report. Folded in from `TELEMETRY-SCOPING.md` (archived 2026-04-26) after the telemetry pipeline shipped.

### decisions locked (do not re-litigate)

- **Headlines (5):** activation rate · fade count · trust gap (3a, with 3b repeat-within-30s in middle as provisional) · paid conversion velocity · momentum today (activations + returners).
- **Three-layer report:** top (5 headlines + drill-downs) · middle (5 key signals) · bottom (remainder). Each metric lives in exactly one home.
- **Min-data thresholds:** every headline + drill-down reads `n/a — needs ≥X` instead of misleading `0`.
- **Translations-before-paid threshold:** 10 (guess, tune at 4 weeks).
- **`anon_session_id`:** issued on landing page (cookie). Persists across pre-auth + post-auth. (Implementation detail in §7.)
- **Pipeline health alerting:** report-only at POC. On-demand SQL (`select * from pipeline_health`) for status. No external alerting until DAU > 100. (See §8.)
- **Confidence-honesty principle:** every event field that could be null says so explicitly (`pending` · `unavailable` · `deferred`). (See §6 + top-of-doc principles.)

### three-layer structure

| layer | contents | purpose |
|---|---|---|
| top | 5 headlines + drill-downs | what the founder must see daily |
| middle | 5 key signals | supporting context, weekly tune-in |
| bottom | remainder | browseable reference, not surfaced unless asked |

Each metric has exactly one home — no double-counting.

### min-data thresholds

Every headline / drill-down has a minimum sample size. Below the threshold, the slot reads `n/a — needs ≥X` instead of a misleading `0` or `0%`. All values are guesses to be tuned at 4 weeks of real data.

| metric area | threshold |
|---|---|
| signups (any signup-derived metric) | ≥ 10 |
| active users (engagement / fade) | ≥ 5 |
| translations (quality / repeat-rate) | ≥ 50 |
| paid users (conversion math) | ≥ 3 |
| translations-before-paid (should-have-paid cohort) | ≥ 10 per user |

### what stays open (flagged in the report itself)

Honest gaps surfaced *in the report* so the founder isn't reading dressed-up "we don't know":

- **All min-data thresholds above** are guesses. Tune at 4 weeks of real data, then revise this doc + the report. Other domain-specific thresholds (e.g. 20 language taps before language-demand call-out) live in the report itself.
- **`repeat_within_30s` as a distrust signal** is unproven. Lives in middle layer as provisional. 4-week observation window before promote-or-cut.
- **`share_intent_proxy`** (bottom-layer 3.4) is speculative. Stays in bottom layer marked as such until a real share button ships and provides ground truth.
- **Onboarding-skip detection** has a 30-min latency by design (server-side fallback in §7). For a faster signal, add page-lifetime tracking — defer until needed.

---

## success metrics driven by telemetry

These require the category-6 pipeline to exist before they can be measured:

- **Thumbs-up rate ≥ 80%** — per-translation, needs thumbs UI + telemetry endpoint
- **Low-confidence flag rate ≤ 15%** — higher means engine + glossary aren't covering input
- **Back-translation divergence within threshold on ≥ 90%** — semantic check between DE→EN and EN→DE round-trip
- **Repeat-within-30-seconds rate ≤ 5%** — caregivers re-translating nearly the same phrase = distrust signal
- **Fallback engine hit rate < 10%** — Gemini should carry most traffic; high fallback = primary is struggling
- **Self-reported accuracy vs Google Translate** — requires side-by-side compare UI; open question

Measurable today from existing telemetry:

- **Signup → first-use conversion** — `select * from public.signup_metrics;`
- **Signin funnel drop-off** — `select * from public.signin_funnel;`
- **Practice engagement** — rows in `public.practice_attempts` per user per day
- **Free → paid conversion** — ratio of `paid_users` to onboarded users
- **Waitlist → signup conversion** — join `waitlist` to `users` on email

---

## query patterns

Canonical one-liners the founder runs before any submission or weekly check-in. Also used as evidence in `SUBMISSION.md`.

```sql
-- signup + first-use counts, lifetime and last 4 days
select * from public.signup_metrics;

-- signin drop-off funnel (8 steps, zero-filled)
select * from public.signin_funnel;

-- paid users (founding members)
select * from public.paid_users;

-- paddle payments with emails that don't match a public.users row
select * from public.unmatched_transactions;

-- still-active waitlist count
select count(*) as waitlist_total
from public.waitlist
where unsubscribed_at is null;

-- practice totals for a given user
select * from public.practice_totals where auth_user_id = '<uuid>';

-- failed signin reasons in the last 7 days
select failure_reason, count(*) as n
from public.signin_events
where event_type = 'signin_failed'
  and created_at > now() - interval '7 days'
group by failure_reason order by n desc;
```

---

## how to add a new event (reference)

1. **Decide the category.** If it's a state-transition on an existing row, add a column. If it's append-only (one row per occurrence), add a table.
2. **Write the migration** in `waitlist/supabase/YYYY-MM-DD-<name>.sql` — include table + any indexes + any views + RLS if user-scoped.
3. **Add the endpoint** in `waitlist/api/` — best-effort telemetry should return 202 on internal error (don't block the user); must-land telemetry (practice, payments) returns the real status.
4. **Wire the client** — emit from the relevant screen.
5. **Add the category section to this doc** — shape, endpoint, view, status marker.
6. **Update `API.md`** — endpoint reference.

PII scrub rule: any free-text field (`failure_reason`, `notes`) must strip email-like substrings server-side before insert.

---

### 8. pipeline health

The founder report opens with a heartbeat. If anything is broken, you see it before reading any numbers.

**View:** `public.pipeline_health` — one row per event source. Columns:

| column | meaning |
|---|---|
| `source` | table or logical source name |
| `last_seen` | most recent `created_at` on that source (or `received_at` for `paddle_transactions`) |
| `count_24h` | rows in the last 24 hours |
| `avg_daily_7d` | rows-per-day averaged over the last 7 days |
| `expected_max_gap` | if `last_seen` is older than this, `flag` goes red |
| `flag` | `green` · `yellow` · `red` · `unknown` |

**Sources tracked:** `signin_events`, `translation_events`, `practice_attempts`, `paddle_transactions`, `ui_events`, `users (signups)`, `event_insert_errors`.

**Flag rules** (top to bottom; first match wins):

1. `source = 'event_insert_errors'` → `red` if any rows in last 24h, else `green`. (Any error in last 24h means *something else* is sick — surface loud.)
2. `last_seen IS NULL` → `unknown` (table empty; no signal yet).
3. `now() - last_seen > expected_max_gap` → `red` (heartbeat missing).
4. `count_24h < 0.5 * avg_daily_7d` → `yellow` (volume halved).
5. `count_24h > 5 * avg_daily_7d` → `yellow` (volume spiked).
6. else → `green`.

**Insert-failure capture — `public.event_insert_errors`**

Best-effort telemetry endpoints (`/api/signin-event`, `/api/telemetry`, `/api/ui-event`) used to swallow downstream insert failures. Now they log to `public.event_insert_errors` via the helper below. The client still gets a 202; the founder sees the failure in `pipeline_health`.

**Helper — `waitlist/api/_lib/event-insert-error.js`**

```js
import { logInsertError } from './_lib/event-insert-error.js';

// Stable signature used by every best-effort endpoint:
await logInsertError(source, error, payload);
//   source : 'signin_events' | 'translation_events' | 'ui_events' | …
//   error  : Error or anything (we extract .message; String() the rest)
//   payload: any (round-tripped through JSON)
```

The helper itself is best-effort — if writing to `event_insert_errors` fails it `console.error`s and returns. No throwing, no retries (would create infinite logging loops).

**Canonical query — only show non-green sources:**

```sql
select * from public.pipeline_health where flag != 'green';
```

Empty result = everything is healthy. Otherwise: read the rows, fix the source.

**Full status:**

```sql
select * from public.pipeline_health order by source;
```

**Alerting:** none at POC. Founder eyeballs the result before reading the report. Revisit when DAU > 100 (per `TELEMETRY-SCOPING.md` decisions-locked).

**Status:** ✅ live (Slice C). Any source for which the corresponding migration has not yet shipped will read `unknown` until it does — by design.
