# Kaya — POC scope + checklist

> What the POC covers, what it excludes, live status, and the quality loop.
> Paired with `PROJECT.md` (master), `POC-USER-STORIES.md` (flows), `PIPELINE.md` (engineering).
> Last updated: 2026-04-25

---

## poc scope

The POC is **web (mobile browser), not native app**. It covers real-time German ⇄ English translation, a practice mode, patient consent, email + password auth with a whitelist gate, voice-minute metering, and a paid checkout path. Everything beyond that — image input, offline mode, patient memory, shift sync, native apps, multi-language output beyond DE ⇄ EN — is parked in the V2 list below.

Status markers:
- ✅ done and working
- 🟡 partial — works but has gaps
- ⬜ not started
- ❌ built ≠ what the scope asked for

---

## checklist

### 1. translation core
- ✅ Voice-first DE ⇄ EN: mic → transcribe → translate → voice + text out (`/api/voice-translate.js`, cascade: Gemini 2.5 Flash-Lite → Groq Whisper + Llama-3.3 → MyMemory → Helsinki-NLP)
- ✅ Big bold output + read-aloud via Web Speech API (`/app/index.html:261`, `/app/index.html:406`)
- ✅ Auto language detection (Gemini auto-detects; Groq Whisper auto-detects)
- 🟡 Medical-term accuracy: 93-entry glossary in `/api/_lib/translate-prompt.js` + prompt tuning for dialect/elderly speech. Glossary is **advisory only** — LLM is told to prefer it but not forced to.
- 🟡 **Scale glossary to ~1000 pairs** (93 existing + ~900 filtered from MeSpEn EN-DE). See `PIPELINE.md` for plan + performance strategy.
- ⬜ **Back-translation confidence check** — translate DE→EN, back-translate EN→DE with second model, flag low confidence on divergence. Catches "Fieber → fire" class of errors that LLM self-reported confidence misses.
- ⬜ Server-side validators: glutanimate DE/EN wordlists + ICD-10-GM for "is this output a known medical term?" check
- ✅ Low-confidence "not sure" flag: 4-tier pills (Confident / Review / Verify / Double-check) in `/app/index.html:630`
- ✅ **Thumbs up/down on every translation** (low-friction UX — tiny icon pair below output, thumbs-down opens an optional inline "what should it have said?" field). Shipped 2026-04-26 on translator's featured card. Inline correction text stays local per metadata-only principle.
- ⬜ Copy button on output
- ⬜ WhatsApp / email share buttons on output

### 1a. dashboard + feature restructure (see US-9, US-10)
- ✅ `/app/` is now a **dashboard** (greeting + two feature cards + minutes meter + optional patient-session link)
- ✅ Current `/app/` translator moved to `/app/translator/`; all inbound links updated
- ✅ Output language picker v2 — English + German featured pills + searchable list for rest
- ✅ Practice mode v2 — flip-card animation · cumulative scoring (today + lifetime) · improved copy · schema `public.practice_attempts` + view `public.practice_totals`

### 2. signup
- ✅ **Email OTP sign-in** shipped 2026-04-24. Pivoted to email + password 2026-04-25.
- ✅ **Route guard** on `/app/`, `/app/consent/`, `/app/practice/` — unsigned users redirect to `/app/signin/`.
- ✅ **First-use event logging** — `/api/translate` and `/api/voice-translate` call `markFirstUse()` after a successful translation, which PATCHes `public.users.first_use_at = now()` (idempotent — only runs if null).
- ✅ **Signup metric query** — `select * from public.signup_metrics;` returns total users + signups with first-use event, lifetime and last-4-days.

**Auth pivot — all shipped 2026-04-25 (see US-1, US-11, US-12 in `POC-USER-STORIES.md`):**
- ✅ Email + password as primary login (OTP stays only for email-verification + password reset)
- ✅ Supabase Auth routed through Resend via custom SMTP — sender is `Kaya <hello@kayacare.app>`
- ✅ Minimal OTP email template (plain-text code, no styling that could render as non-copyable image) + branded "tap here to continue" email
- ✅ Whitelist gate — `public.users.whitelisted_at` column; signin blocks non-whitelisted users with waitlist message
- ✅ Signin drop-off telemetry — `public.signin_events` table + funnel view

### 3. consent
- ✅ App-level consent screen before first translation (`/app/consent/index.html`)
- ✅ Patient consent flow: nickname field + verbal consent tickbox + **proxy consent option** (family/guardian agreement) all shipped
- 🟡 10-sec verbal consent audio capture: **deferred to V2**. Current build reads DE/EN prompt to patient and records tickbox — no audio stored.
- ✅ Active-session badge with patient initials + timer (`/app/session.js:72`)

### 4. practice mode
- ✅ Flashcards (42 curated phrases across 6 categories: Handover, Symptoms, Medication, Mobility, Emergency)
- ❌ Scoring is *comprehension* (type/speak English guess), not *pronunciation* — scope asked for pronunciation scoring that moves card when diction is accurate
- ✅ Medical default category
- ✅ Score display + verdict + got/missed feedback

### 5. payment
- ✅ `/pricing.html` has Paddle **live** checkout button wired
- ✅ Server-side webhook verified (`/api/paddle-webhook.js`, HMAC-SHA256 signed) → writes `paid_at` + `paid_tier` on `public.users`
- 🟡 Gating — pricing page hides the CTA for paid users ("You're a founding member"), but app features are not yet gated on `paid_at`
- ✅ Production Paddle config live

### 5a. positioning copy
- ✅ "GDPR compliant" swept from marketing; legal GDPR language kept in `privacy.html` / `impressum.html` / `terms.html`
- ✅ Landing hero redesigned — **"Get started"** is now the primary CTA (not "Join waitlist"); healthcare-specialist positioning, partner section, GDPR badge
- ✅ FAQ updated to reflect online-only POC

### 6. what's built out-of-POC-scope (fine to keep, don't expand)

- Waitlist capture via Supabase + Resend email (`/api/waitlist.js`)
- Full marketing site: `index.html`, `pricing.html`, `privacy.html`, `terms.html`, `impressum.html`, `refund-policy.html`, `press.html`, `thanks.html`
- 6 testimonial portraits in `/Testimonials/`

---

## v2 parking lot — do not build now

These are in the scoping doc but explicitly deferred:

- Image/video input for translation
- External device sync (ring/necklace mic)
- Patient memory across sessions (translation history tied to patient)
- Patient workspace UI (filters by patient/date)
- Patient summary generator (date range, add-more-context flow)
- Shift / patient-allocator sync
- Doctor contact + visit-hour schedule
- Lock-screen widget
- Social feed (share best practices, earn points)
- Emergency mode (impeded patient speech)
- Patient-level self-training
- User-level self-training
- Native iOS / Android apps (POC is mobile web)
- Facebook / Instagram / LinkedIn SSO (POC uses email+pw only)
- **Offline mode (WASM local pipeline)** — was originally planned inside POC (whisper.cpp + Helsinki + Piper all in-browser), dropped for POC due to bundle size + mobile cold-start. **Required for main product** per scope; re-evaluate engine choices then.
- 10-sec verbal-consent audio capture (currently tickbox only)

---

## success metrics

### engagement (from scope)
- 7-day retention ≥ 30%
- ≥ 5 translations/user/day among actives
- ≥ 10% of users try practice mode twice

### translation quality (telemetry-driven)

The quality metrics (thumbs-up rate, low-confidence flag rate, back-translation divergence, repeat-within-30s, fallback hit rate, Google-Translate self-compare) all depend on the translation-events telemetry pipeline, which isn't built yet.

**Target thresholds + full metric list live in `TELEMETRY.md`** — don't duplicate them here.

### practice
- Median flashcard score ≥ 70 after 10 attempts (signal that the practice mode is actually teachable)

---

## known quality issues — translation

These are the "nagging issues" to fix before GTM:

1. **LLM-self-reported confidence** — Gemini/Groq return `confidence: 1–5` but there's no ground-truth validation. A confidently wrong translation slips through.
2. **No transcription confidence** — Groq Whisper returns text with no confidence. If it mishears "Atemnot" as "Atemrot," the translation downstream is garbage and nothing flags it.
3. **Glossary is advisory, not enforced** — If the model ignores the glossary, `Fieber` could translate as "fire" instead of "fever."
4. **MyMemory fallback has no confidence** — Community-sourced, null confidence, labeled "double-check" in UI.
5. **No spell-check / medical-term validation** — nothing cross-checks output against a medical dictionary.
6. **General-purpose LLMs, no eldercare fine-tune** — Gemini/Groq/Helsinki are general models. DeepL was considered, dropped for quota.
7. **Dialect reconstruction is prompt-instructed, not validated** — the prompt asks the LLM to reconstruct Bavarian/Swabian/Saxon/Plattdeutsch into standard German before translating, but multi-step prompt instructions aren't reliable on poor audio.

---

## telemetry

Moved to **`TELEMETRY.md`** — principles, categories (auth funnel, signup metrics, practice attempts, payments, waitlist lifecycle, translation events), success metrics, canonical SQL queries, and the recipe for adding a new event.

---

## quality improvement loop

A separate track from telemetry: how we actually *improve* translation quality over time using the data we collect.

### user-provided signals (real-time UX)
- **Thumbs up / down** below every translation output. Tiny icon pair, not modal. Thumbs-down opens a one-tap-away inline field: "what should it have said?" (optional).
- Implicit signals: repeat-translation-within-30s, practice-mode-opened-after-translation.

### gold standard eval (batch, offline)
- **`/eval/gold-standard.tsv`** — checked-in dataset of DE↔EN pairs, hand-verified by a native German speaker with eldercare context.
- Start size: **~150 pairs** covering ADLs, symptoms, vitals, meds, emergency phrases, handover language. Grow to 500+ over time.
- Format: `category | de_phrase | en_accepted | notes`
- **Batch eval script** (`/eval/run.js`) runs the current pipeline over all gold pairs, produces a quality score using:
  - Exact match rate
  - Semantic similarity (embedding cosine) vs accepted translation
  - Medical-term retention (did key terms survive the translation?)

### fine-tune loop (batch, tied to app releases)
> **Scope: updates the glossary and prompt, not model weights.** We are not training model parameters. Fine-tune = data-driven edits to `/api/_lib/translate-prompt.js` + glossary file.

Cadence: every 2 weeks, or before any release.

1. **Collect** — from telemetry: thumbs-down events, low-confidence translations, back-translation divergence outliers, validator misses.
2. **Cluster** — group similar failing phrases (simple: embedding-based clustering).
3. **Review** — human looks at top 20 clusters. Decides: glossary addition? prompt tweak? transcription issue? out of scope?
4. **Edit** — make the change in code. Commit.
5. **Regression test** — run gold-standard eval before and after. Ship only if score ≥ previous score.
6. **Release** — new app version. Log what changed in release notes + in `PIPELINE.md` decision log.

### POC checklist for quality loop
- ✅ Thumbs UI on translator page (see translation core) — shipped 2026-04-26 with `/api/telemetry` + `translation_events` table
- ⬜ Initial 150-phrase gold standard (`/eval/gold-standard.tsv`) — **needs a native DE eldercare reviewer**
- ⬜ `/eval/run.js` batch eval script
- ⬜ First clustered review of user feedback (after we have 2 weeks of usage)
- ⬜ Document the fine-tune cadence in `/eval/README.md`
