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
- **Response (200):** `{ ok: true, translation, engine, confidence, ... }`
- **Errors:** `400 empty_text | text_too_long | invalid_json`, `503 all_engines_failed`.
- **Called from:** `/app/translator/` (text path).
- **Cascade:** Gemini 2.5 Flash-Lite → Groq Llama-3.3 70B → DeepL → Helsinki-NLP (see `_lib/engines.js`).

### `POST /api/voice-translate`

- **Purpose:** one-shot audio → translated text + source transcription.
- **Auth:** optional Bearer (used for `markFirstUse` + `trackVoiceMinutes`).
- **Request:** raw audio bytes (webm / mp4 / ogg / wav / flac / mp3) as body; `Content-Type: audio/*`. Query params: `from`, `to`, `duration_sec` (for minute metering).
- **Limit:** 20 MB body cap.
- **Response (200):** `{ ok: true, transcript, translation, engine, confidence }`
- **Errors:** `400 content_type_must_be_audio | empty_audio`, `413 audio_too_large`, `503 all_engines_failed`.
- **Called from:** `/app/translator/` (mic path).
- **Cascade:** Gemini multimodal (one-shot) → Groq Whisper-large-v3-turbo → text cascade.
- **Quota:** voice minutes tracked per user for the free-tier meter (30 min/month).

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

**Not yet built:** `/api/telemetry` for translation events. Listed in `POC.md` telemetry checklist.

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
