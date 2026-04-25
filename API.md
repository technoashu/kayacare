# Kaya — API reference

> Every endpoint in `/waitlist/api/*.js`, grouped by purpose.
> All endpoints run on Vercel Edge (Node.js serverless).
> Last updated: 2026-04-25

---

## auth model

Most endpoints that write user data require a **Bearer token from Supabase session** on the `Authorization` header. The server resolves the user by calling Supabase's `/auth/v1/user` endpoint with the token; if that succeeds we get `auth_user_id` (the UUID from `auth.users`) and write against `public.users` using the service-role key.

Three patterns in use:

- **No auth** — public endpoints (waitlist signup, config, unsubscribe link).
- **Bearer via Supabase session** — `user-profile`, `practice-record`, `signin-event` (optional, auth enriches but isn't required for the event).
- **Best-effort Bearer** — `translate`, `voice-translate` call `markFirstUse()` fire-and-forget. If the token is missing or invalid, the translation still succeeds; we just don't mark first use.
- **Secret-gated** — `paddle-webhook` verifies HMAC-SHA256 against `PADDLE_WEBHOOK_SECRET`; `admin-blast-waitlist` checks `ADMIN_BLAST_SECRET` in the JSON body.

`markFirstUse()` / `trackVoiceMinutes()` / `paddle-webhook` all resolve users server-side via Supabase so the client never sends a user-id. Nothing client-supplied is trusted for identity.

---

## translation

### `POST /api/translate`

- **Purpose:** text-in, text-out DE ⇄ EN translation.
- **Auth:** optional Bearer (used for `markFirstUse`).
- **Request body:** `{ text: string (≤ 2000), from: 'de'|'en'|'auto', to: 'de'|'en' }`
- **Response (200):** `{ ok: true, translation, engine, confidence, event_id, anon_session_id, anon_session_synthetic?, ... }` — `event_id` is the `translation_events` row generated server-side; client uses it as `parent_event_id` on follow-up emissions (thumbs/copy/play). `anon_session_synthetic: true` indicates the server minted a session id because the client didn't pass one.
- **Errors:** `400 empty_text | text_too_long | invalid_json`, `503 all_engines_failed` (cascade catch emits `translation_failed` to `translation_events`).
- **Called from:** `/app/translator/` (text path).
- **Cascade:** Gemini 2.5 Flash-Lite → Groq Llama-3.3 70B → DeepL → Helsinki-NLP (see `_lib/engines.js`).
- **Telemetry:** server-side `translated` event emitted via `_lib/emit-translation-event.js` through Edge `waitUntil` (with `Promise.race(500ms)` fallback per gotcha #18). Event carries engine, confidence_tier (with honesty states `pending | unavailable | deferred`), `input_text_hash` (sha256, no content), glossary_hit_count, duration_ms.

### `POST /api/voice-translate`

- **Purpose:** one-shot audio → translated text + source transcription.
- **Auth:** optional Bearer (used for `markFirstUse` + `trackVoiceMinutes`).
- **Request:** raw audio bytes (webm / mp4 / ogg / wav / flac / mp3) as body; `Content-Type: audio/*`. Query params: `from`, `to`, `duration_sec` (for minute metering).
- **Limit:** 20 MB body cap.
- **Response (200):** `{ ok: true, transcript, translation, engine, confidence, event_id, anon_session_id, anon_session_synthetic? }` — same `event_id` contract as `/api/translate`.
- **Errors:** `400 content_type_must_be_audio | empty_audio`, `413 audio_too_large`, `503 all_engines_failed` (cascade catch emits `translation_failed`).
- **Called from:** `/app/translator/` (mic path).
- **Cascade:** Gemini multimodal (one-shot) → Groq Whisper-large-v3-turbo → text cascade.
- **Quota:** voice minutes tracked per user for the free-tier meter (30 min/month).
- **Telemetry:** same server-side `translated` emission via `waitUntil` as `/api/translate`.

### `POST /api/transcribe`

- **Purpose:** transcription-only (no translation). Used by practice mode when the learner speaks their English guess.
- **Auth:** none.
- **Request:** raw audio bytes (≤ 25 MB), `Content-Type: audio/*`.
- **Response (200):** `{ ok: true, text }`
- **Errors:** `400 content_type_must_be_audio | empty_audio`, `413 audio_too_large`.
- **Called from:** `/app/practice/` (speak-your-guess input).
- **Engine:** Groq Whisper. On failure, client falls back to typed input.

### `POST /api/tts`

- **Purpose:** text-to-speech proxy.
- **Auth:** none.
- **Request body:** `{ text: string, lang?: string }`
- **Response:** `audio/mpeg` stream.
- **Errors:** `503` if both Sarvam and ElevenLabs are down (client falls back to Web Speech API).
- **Called from:** `/app/translator/` (read-aloud button), `/app/practice/` (hear-it button).
- **Provider chain:** Sarvam (founder credits, Indic + Indian-English) → ElevenLabs (English fallback) → client-side Web Speech.

### `GET /api/config`

- **Purpose:** returns public Supabase URL + anon key so the browser can boot without hardcoding secrets in HTML.
- **Auth:** none.
- **Response (200):** `{ supabaseUrl, supabaseAnonKey }` with `Cache-Control: public, max-age=60`.
- **Errors:** `500 server_misconfigured`.
- **Called from:** every authenticated page (`/app/`, `/app/signin/`, etc.) on boot.

---

## auth + user

### `POST /api/user-profile`

- **Purpose:** save onboarding profile (`display_name`, `primary_language`, `german_level`); sets `onboarded_at = now()`.
- **Auth:** required — Bearer (Supabase access token).
- **Request body:** `{ display_name: string (≤ 32, optional), primary_language: enum (optional), german_level?: enum, app_consent: true }` — only `app_consent` is strictly required so the "skip for now" path works.
- **Response (200):** `{ ok: true }`.
- **Errors:** `401 not_authenticated`, `400 missing_consent | invalid_display_name | invalid_language`, `500 server_misconfigured`.
- **Called from:** `/app/onboarding/`.

### `POST /api/signup-complete`

- **Purpose:** fire the welcome email for a newly-signed-up user. Hooked from `/app/signup/` after OTP verify + auto-confirm paths + email-link return.
- **Auth:** required — Bearer (Supabase access token). Resolved via Supabase `/auth/v1/user` endpoint.
- **Request body:** none.
- **Response (200):** `{ ok: true }` even if the email send fails (client is fire-and-forget; failures log to Vercel).
- **Errors:** `401 not_authenticated` (bad/missing Bearer), `500 misconfigured` (env missing).
- **Implementation note — Edge fire-and-forget.** `sendWelcomeEmail(user.id)` **must be awaited** before returning. Edge runtime terminates the function when the Response returns, killing unawaited promises. Documented in `feedback_platform_gotchas.md #18`.
- **Client note — keepalive.** Client-side `fetch()` to this endpoint uses `keepalive: true` because the signup page immediately navigates to `/app/` after — without keepalive, the browser cancels the in-flight request on unload.
- **CAS-guard:** `welcome-email.js` claims `welcome_email_sent_at = now() WHERE welcome_email_sent_at IS NULL`. Safe to call multiple times — only the winner sends.

### `POST /api/signin-event`

- **Purpose:** signup/signin funnel telemetry. Best-effort; client always sees success.
- **Auth:** optional Bearer (enriches row with `auth_user_id` when present).
- **Request body:** `{ anon_session_id?: uuid, event_type: enum, failure_reason?: string }`
- **Allowed `event_type`s:** `signup_email_submitted`, `signup_password_set`, `signup_email_verified`, `signin_attempted`, `signin_succeeded`, `signin_failed`, `forgot_password_requested`, `forgot_password_completed`.
- **Response:** `202` (always, even on internal error — telemetry is best-effort).
- **Errors:** `400 invalid_event_type` only.
- **Called from:** `/app/signin/`, `/app/signup/`, `/app/forgot-password/`.
- **PII scrub:** email-like substrings in `failure_reason` are replaced with `[email]` before insert.

---

## telemetry

### `POST /api/practice-score`

- **Purpose:** LLM-scored comparison of learner's English guess vs accepted translation. Returns 0–100 score + verdict + got/missed highlights.
- **Auth:** none (the score itself; recording the attempt requires auth — see below).
- **Request body:** `{ referenceEn: string, learnerGuess: string (≤ 500) }`
- **Response (200):** `{ ok: true, score, verdict, gotRight, missed, tip }`
- **Errors:** `400 missing_reference | empty_guess | guess_too_long`, `503 all_engines_failed`.
- **Called from:** `/app/practice/`.
- **Cascade:** Gemini → Groq.

### `POST /api/practice-record`

- **Purpose:** persist a scored attempt so today/lifetime totals survive reload.
- **Auth:** required — Bearer. Unlike `signin-event`, this one must actually land.
- **Request body:** `{ card_id: string, score: number|null, verdict: enum }` (`correct | close | partial | wrong | skipped | unscored`)
- **Response (200):** `{ ok: true }`.
- **Errors:** `401 not_authenticated`, `400 invalid_*`, `500`.
- **Called from:** `/app/practice/` after each flip.
- **Writes:** `public.practice_attempts` (auth_user_id, card_id, score, verdict, created_at).

### `POST /api/telemetry`

- **Purpose:** translation event log + follow-up signals (thumbs / copy / play / share / translation_failed). Powers founder-report headlines (trust gap, fade count, momentum).
- **Auth:** optional Bearer (enriches row with `auth_user_id` when present; anon emission allowed).
- **Request body:** `{ event_id?: uuid, parent_event_id?: uuid, anon_session_id: uuid, event_type: enum, engine?, confidence_tier?, back_translation_divergence?, glossary_hit_count?, input_lang?, output_lang?, duration_ms?, input_text_hash?, tts_used?, tts_failed? }`
- **Allowed `event_type`s:** `translated | thumbs_up | thumbs_down | copied | played | shared | translation_failed`. Only `translated` carries shape fields; follow-ups link to the originating row via `parent_event_id`.
- **Response (200):** `{ ok: true, event_id }` (server-generated if absent).
- **Errors:** best-effort `202` even on insert failure — failures log to `event_insert_errors` via `_lib/event-insert-error.js`. Validation-only failures may return `400`.
- **Called from:** `/app/translator/` (thumbs / copy / play / share). The `translated` event itself is emitted server-side from `/api/translate` + `/api/voice-translate` — clients only POST follow-ups here.
- **Writes:** `public.translation_events`. Server-side validation: engine regex `[a-z0-9_+-]{1,80}`, `input_text_hash` must be 64-char sha256 hex (else dropped), `parent_event_id` required for non-`translated` types.

### `POST /api/ui-event`

- **Purpose:** UI emitter events — landing, onboarding, language picker, pricing, consent. Powers GTM funnel + silent-demand signals (`coming-soon` language taps, pricing-no-checkout cohort, consent abandonment).
- **Auth:** optional Bearer.
- **Request body:** `{ event_type: enum, payload?: jsonb, anon_session_id: uuid }`
- **Allowed `event_type`s:** `landing_visited`, `onboarding_viewed`, `onboarding_completed`, `onboarding_skipped`, `language_picker_opened`, `language_picker_tapped`, `pricing_viewed`, `consent_started`, `consent_submitted`, `session_started` (payload `{ resumed: bool }` — true if consent flow was opened from a dashboard resume tile, false for fresh patients), `patient_switch` (fires when a resume tile is tapped while another session is already active; the active session is auto-closed before navigation).
- **Response:** `202` (always — best-effort). Insert capped at 500ms via `Promise.race` per gotcha #18.
- **Errors:** silently logged to `event_insert_errors`; client always sees 202.
- **Called from:** inline `<script>` in `index.html` (landing) + `pricing.html`, plus `/app/onboarding/`, `/app/consent/`, `/app/translator/` (language picker).
- **Writes:** `public.ui_events`. Anon-session lifecycle helper at `_lib/anon-session.js` reads cookie/body and mints if needed.
- **Server-side fallback:** `public.backfill_onboarding_skips()` SQL function (service_role-only execute) catches mobile-backgrounded skips that `pagehide`/`beforeunload` miss, after 30 min.

---

## payments

### `POST /api/paddle-webhook`

- **Purpose:** receive Paddle `transaction.completed` webhook, credit `public.users` with `paid_at` + `paid_tier` + `paid_transaction_id`.
- **Auth:** HMAC-SHA256 signature against `PADDLE_WEBHOOK_SECRET` in the `Paddle-Signature` header. Format: `ts=<unix>;h1=<hex>`.
- **Request:** raw JSON from Paddle.
- **Response:** `200 ok` on success *and* on idempotent retry (event_id collision). `401` on signature mismatch (silent). `500 misconfigured` if env missing.
- **Idempotency:** `public.paddle_transactions.event_id` is UNIQUE — Paddle retries are safe.
- **Logging:** *every* event (matched or not) is logged to `public.paddle_transactions` so manual reconciliation is possible.

---

## mutation + lifecycle

### `POST /api/waitlist`

- **Purpose:** waitlist signup. Validates → inserts into Supabase `public.waitlist` → sends confirmation via Resend.
- **Auth:** none. Honeypot field (`website`) drops bots silently.
- **Request body:** `{ name, email, consent: true, website?: honeypot }`
- **Response:** `200 { ok: true }` on success; `400 consent_required | invalid_name | invalid_email | invalid_json`.
- **Called from:** `index.html` (`#waitlist` form).
- **Email:** `Kaya <hello@kayacare.app>`, subject *"You're on the Kaya waitlist"*.

### `GET /api/unsubscribe?token=<uuid>`

- **Purpose:** one-click unsubscribe from the waitlist email footer. Sets `unsubscribed_at` on the matching row. Returns a friendly HTML confirmation page.
- **Auth:** token-gated (`unsubscribe_token` UUID stored on the row).
- **Response:** HTML page (200 confirmation, 400 invalid token, 500 server error).

---

## admin

### `POST /api/admin-backfill-welcome`

- **Purpose:** sweep `public.users` for anyone without a `welcome_email_sent_at` and fire the welcome email. Covers users who signed up before the signup-complete hook shipped, or anyone the hook missed.
- **Auth:** `ADMIN_BLAST_SECRET` in JSON body (same secret as the waitlist blast — single founder-only credential).
- **Request body:** `{ secret: string, dry_run?: bool, limit?: int (max 500), only_email?: string }`
  - `dry_run: true` → returns pending count + first 5 sample rows, sends nothing.
  - `only_email: "..."` → targets a single user. Useful for manual backfills of specific people.
- **Response:** `{ sent, skipped, failed, errors, total_considered }`.
- **Rate limit:** `BATCH_SLEEP_MS = 130` → ~7.5 req/s.
- **Usage:** founder-only via `curl`. Also runnable as a cron if we add one later.
- **Idempotency:** CAS-guarded via `welcome-email.js` — running twice never double-sends.

### `POST /api/admin-blast-waitlist`

- **Purpose:** one-off "Kaya is live" blast to all waitlist members. Idempotent via `blast_sent_at` column.
- **Auth:** `ADMIN_BLAST_SECRET` in JSON body.
- **Request body:** `{ secret: string, dry_run?: bool, limit?: int (max 500) }`
- **Response:** `{ ok: true, sent, skipped, errors }`.
- **Rate limit:** `BATCH_SLEEP_MS = 120` → ~8 req/s, under Resend's 10/s default.
- **Usage:** founder-only, via `curl`.

---

## shared libs — `/api/_lib/`

Not deployed as routes (Vercel ignores `_`-prefixed directories).

- **`engines.js`** — the translation cascade. Exports `cascadeText`, `cascadeVoice`, `cascadeScore`, `transcribeViaGroq`. Shared by `/api/translate`, `/api/voice-translate`, `/api/transcribe`, `/api/practice-score`.
- **`mark-first-use.js`** — `markFirstUse(authHeader, source)` PATCHes `public.users.first_use_at = now()` if null (idempotent, fire-and-forget). Also exports `trackVoiceMinutes` for the free-tier meter.
- **`welcome-email.js`** — CAS-guarded welcome email. Claims `welcome_email_sent_at = now() WHERE welcome_email_sent_at IS NULL`, only sends on win. Missed email beats duplicate email.
- **`translate-prompt.js`** — 93-entry medical glossary + system-prompt builder. Shared by text + voice translate paths.

---

## cross-cutting patterns

Reusable idioms that show up in more than one endpoint. If you build a new endpoint that needs one of these, copy the pattern — don't re-invent.

### HMAC-SHA256 signature verification (WebCrypto, Edge-safe)

Used by `paddle-webhook`. Edge runtime doesn't expose `node:crypto`, so import `crypto.subtle` globals directly.

```js
async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Paddle: Paddle-Signature: ts=<unix>;h1=<hex>
// Compute HMAC of `${ts}:${rawBody}` and timing-safe compare.
```

Always parse the raw request body as a string *before* JSON.parse — the HMAC is over the raw bytes. Once you `req.json()`, the raw form is gone.

### CAS update — "did I win the transition?"

Used by `mark-first-use` (first_use_at) and `welcome-email` (welcome_email_sent_at). The pattern: set a column only if it's still null, and know whether you were the one who set it.

```
PATCH /rest/v1/users?auth_user_id=eq.<id>&<col>=is.null
Prefer: return=representation
Body:   { "<col>": "2026-04-25T12:00:00Z" }
```

Response is an array. **Non-empty → you won the CAS** (safe to fire side-effect: welcome email, telemetry event, external webhook). **Empty → already set, do nothing.** Race-safe without explicit locks and idempotent under Paddle-style retries.

Requires service-role key because the row may not match RLS for the anon user at that moment.

### Idempotent INSERT via PostgREST

Used for `public.paddle_transactions.event_id` (UNIQUE). When an upstream retries the same event, we want "insert-or-no-op" without a 409.

```
POST /rest/v1/paddle_transactions
Prefer: resolution=ignore-duplicates
Body:   { "event_id": "...", ... }
```

Combined with a UNIQUE constraint on the natural key, gives you at-most-once processing even under webhook retries. Use this instead of a `SELECT … if not exists` pre-check.

### Service-role vs anon key — where each runs

- **Anon key** (shipped to the browser via `/api/config`) — boots the Supabase JS client, reads what RLS allows the signed-in user to read, writes user-scoped rows through RLS.
- **Service-role key** (server-only, `SUPABASE_SERVICE_ROLE_KEY`) — used by `/api/*` endpoints when they need to write rows the user can't write through RLS (first_use_at, welcome_email_sent_at, paid_at, admin blast counters, telemetry) or resolve a user from a Bearer token they were given.

Rule: if an endpoint trusts a Bearer token, it must call Supabase `/auth/v1/user` with *that* token to get the `auth_user_id` — never accept a user-id in the request body. The service-role key is only used *after* identity is established (or for un-attributed admin work like the waitlist blast).
