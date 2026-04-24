# Kaya — source of truth

> **Read this first in every session.** Update it when we ship a milestone or change scope.
> If something here disagrees with the code, the code wins — fix this doc.
> Last updated: 2026-04-24

---

## what we're building

Kaya is a real-time **German ⇄ English translation web app for caregivers** working in German elderly care homes. Built for non-native German speakers (roughly A1–B2 level) who need medical-context translation their B1 course didn't cover. Voice-first, with text and image input. GDPR-grade privacy. Patient-level consent before use.

Brand name "Kaya" is still a placeholder (Tagalog for "capable"). Domain: `kayacare.app`.

---

## who it's for

Healthcare assistants in Germany — imported from India, Philippines, Indonesia, Morocco, Tunisia, Latin America, Hungary, Poland, Brazil. They assist doctors/nurses at home visits or hospital facilities. Generally young, relatively junior role, often a ladder to bigger responsibilities. They've taken German courses but struggle with dialects, medical vocabulary, and elderly speech patterns.

Google Translate fails them because it has no medical context, no dialect handling, and no patient-level workflow.

---

## distribution

- Facebook (primary — migrant worker groups)
- Instagram
- Employer/nursing-community partnerships

---

## interface

**Input**
- Voice (phone mic) — primary
- Text
- Image (V2)
- External devices: ring/necklace mic (V2)

**Output**
- Big bold text (default) + tap to read aloud
- Copy / share via WhatsApp / email

---

## pricing

Freemium: free tier → €2/month upgrade. Possibly increase later once retention is proven.

---

## POC scope — what we're shipping now

The POC is **web (mobile browser), not native app**. It covers translation + practice + consent + payment path. Everything else is V2.

POC checklist status markers:
- ✅ done and working
- 🟡 partial — works but has gaps
- ⬜ not started
- ❌ built ≠ what the scope asked for

### 1. translation core
- ✅ Voice-first DE ⇄ EN: mic → transcribe → translate → voice + text out (`/api/voice-translate.js`, cascade: Gemini 2.5 Flash-Lite → Groq Whisper + Llama-3.3 → MyMemory → Helsinki-NLP)
- ✅ Big bold output + read-aloud via Web Speech API (`/app/index.html:261`, `/app/index.html:406`)
- ✅ Auto language detection (Gemini auto-detects; Groq Whisper auto-detects)
- 🟡 Medical-term accuracy: 93-entry glossary in `/api/_lib/translate-prompt.js` + prompt tuning for dialect/elderly speech. Glossary is **advisory only** — LLM is told to prefer it but not forced to.
- 🟡 **Scale glossary to ~1000 pairs** (93 existing + ~900 filtered from MeSpEn EN-DE). See `PIPELINE.md` for plan + performance strategy.
- ⬜ **Back-translation confidence check** — translate DE→EN, back-translate EN→DE with second model, flag low confidence on divergence. Catches "Fieber → fire" class of errors that LLM self-reported confidence misses.
- ⬜ Server-side validators: glutanimate DE/EN wordlists + ICD-10-GM for "is this output a known medical term?" check
- ✅ Low-confidence "not sure" flag: 4-tier pills (Confident / Review / Verify / Double-check) in `/app/index.html:630`
- ⬜ **Thumbs up/down on every translation** (low-friction UX — tiny icon pair below output, thumbs-down opens an optional inline "what should it have said?" field)
- ⬜ Copy button on output
- ⬜ WhatsApp / email share buttons on output

### 1a. dashboard + feature restructure (see US-9, US-10)
- ⬜ `/app/` becomes a **dashboard** (greeting + two feature cards + minutes meter + optional patient-session link)
- ⬜ Current `/app/` translator moves to `/app/translator/`; all inbound links updated
- ⬜ Output language picker v2 — English + German featured pills + searchable list for rest
- ⬜ Practice mode v2 — flip-card animation · cumulative scoring (today + lifetime) · improved copy · schema `public.practice_attempts` + view `public.practice_totals`

### 2. signup
- ✅ **Email OTP sign-in** shipped 2026-04-24. Being pivoted to email + password (see below).
- ✅ **Route guard** on `/app/`, `/app/consent/`, `/app/practice/` — unsigned users redirect to `/app/signin/`.
- ✅ **First-use event logging** — `/api/translate` and `/api/voice-translate` call `markFirstUse()` after a successful translation, which PATCHes `public.users.first_use_at = now()` (idempotent — only runs if null).
- ✅ **Signup metric query** — `select * from public.signup_metrics;` returns total users + signups with first-use event, lifetime and last-4-days.

**Auth pivot (under build 2026-04-25) — see US-1, US-11, US-12 in `POC-USER-STORIES.md`:**
- ⬜ Email + password as primary login (OTP stays only for email-verification + password reset)
- ⬜ Supabase Auth routed through Resend via custom SMTP — sender becomes `Kaya <hello@kayacare.app>`
- ⬜ Minimal OTP email template (plain-text code, no styling that could render as non-copyable image)
- ⬜ Whitelist gate — `public.users.whitelisted_at` column; signin blocks non-whitelisted users with waitlist message
- ⬜ Signin drop-off telemetry — `public.signin_events` table + funnel view

### 3. consent
- ✅ App-level consent screen before first translation (`/app/consent/index.html`)
- 🟡 Patient consent flow: nickname field + verbal consent tickbox works; **proxy consent option missing** (checkbox + free-text for family/guardian agreement)
- 🟡 10-sec verbal consent audio capture: scope says capture audio clip, current build only reads DE/EN prompt to patient and records tickbox — **no audio actually stored**
- ✅ Active-session badge with patient initials + timer (`/app/session.js:72`)

### 4. practice mode
- ✅ Flashcards (42 curated phrases across 6 categories: Handover, Symptoms, Medication, Mobility, Emergency)
- ❌ Scoring is *comprehension* (type/speak English guess), not *pronunciation* — scope asked for pronunciation scoring that moves card when diction is accurate
- ✅ Medical default category
- ✅ Score display + verdict + got/missed feedback

### 5. payment
- 🟡 `/pricing.html` has Paddle **sandbox** checkout button wired
- ⬜ Server-side entitlement check (no `/api/` endpoint verifies payment)
- ⬜ Gating — paid features are not actually gated anywhere
- ⬜ Production Paddle config (currently sandbox only)

### 5a. positioning copy (under revision 2026-04-25)
- ⬜ Replace all **"GDPR compliant"** marketing claims with **"Care-home-safe"** wording (brand-distinctive, clinical-feeling, less legalese). Sweep: `index.html`, `pricing.html`, any feature callout that uses "GDPR" as marketing rather than as a legal statement. Keep the legal GDPR wording intact in `privacy.html` / `impressum.html` / `terms.html` — those are legal declarations, not marketing.
- ⬜ Landing hero CTAs revert to waitlist-primary: **"Join the waitlist for early access"** (primary) + **"Already invited? Sign in"** (secondary, `/app/signin/`). Nav CTA: *"Join waitlist"*.
- ⬜ FAQ: rewrite the *"Does Kaya work without internet?"* answer to match current state (online-only for POC; offline is V2).

### 6. what's built out-of-POC-scope (fine to keep, don't expand)

- Waitlist capture via Supabase + Resend email (`/api/waitlist.js`)
- Full marketing site: `index.html`, `pricing.html`, `privacy.html`, `terms.html`, `impressum.html`, `refund-policy.html`, `press.html`, `thanks.html`
- 6 testimonial portraits in `/Testimonials/`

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

## this sprint — what we're doing now

User goal: **seamless user flow, end-to-end tested, aligned to this doc. Then GTM.**

Proposed order (not yet agreed):
1. Walk the intended flow end-to-end in a browser, list every gap/regression we hit.
2. Fix the POC ⬜ items that block a coherent flow (signup? copy/share? proxy consent? audio clip? pronunciation scoring? payment gating?) — we'll decide which are GTM-blockers vs punt-to-V2.
3. Fix the top 1–2 translation quality issues (probably: transcription confidence + glossary enforcement).
4. Build a short "smoke test" checklist we can re-run every deploy.
5. Lock copy, polish mobile, push to production Paddle.

---

## V2 parking lot — do not build now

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
- Facebook / Instagram / LinkedIn SSO (POC uses email+pw only — and even that isn't built yet)
- **Offline mode (WASM local pipeline)** — was originally planned inside POC (whisper.cpp + Helsinki + Piper all in-browser), dropped for POC due to bundle size + mobile cold-start. **Required for main product** per scope; re-evaluate engine choices then.

---

## success metrics

### engagement (from scope)
- 7-day retention ≥ 30%
- ≥ 5 translations/user/day among actives
- ≥ 10% of users try practice mode twice

### translation quality (telemetry-driven)
These require the telemetry pipeline to exist — see "telemetry" below.

- **User thumbs-up rate ≥ 80%** — per-translation signal
- **Low-confidence flag rate ≤ 15%** — if higher, our engine + glossary aren't covering the input well
- **Back-translation divergence within threshold on ≥ 90% of translations** — semantic-similarity check between DE→EN and EN→DE round-trip
- **Repeat-within-30-seconds rate ≤ 5%** — when caregivers re-translate nearly the same phrase quickly, it's a distrust signal
- **Fallback engine hit rate < 10%** — primary (Gemini) should be handling most traffic; high fallback rate means primary is struggling
- **Self-reported accuracy vs Google Translate** (from original scope) — requires showing both translations side-by-side; see open question

### practice
- Median flashcard score ≥ 70 after 10 attempts (signal that the practice mode is actually teachable)

---

## telemetry

### principle
- **Metadata-only by default.** Every translation emits a content-free event with: session ID (anonymous), engine used, confidence tier, back-translation divergence score, glossary hit count, timestamp. No translation text, no transcription text, no patient nickname.
- **Content-level data is opt-in only.** A "help improve Kaya" toggle in settings (off by default) unlocks full transcription + translation capture. Used to grow the hand-curated glossary and catch systematic failure modes over time.
- **Retention:** metadata events kept 180 days. Opt-in content events kept 365 days. User can delete all data via account settings (GDPR right to erasure).

### confidence honesty principle
When a quality signal can't be produced (offline, rate-limited, engine crash, etc.), the UI says so. It does **not** silently show a translation with no confidence badge — that reads as "we trust this," which is a lie if we haven't checked. States:
- `pending` — check will run when connection returns (offline mode, V2)
- `unavailable` — engine returned no confidence (e.g., MyMemory fallback — already handled today as "Backup translator — double-check")
- `deferred` — we'll retroactively update the badge when the check completes

### pipe (option A — thin, queryable, no dashboard yet)
- Each translation response from `/api/voice-translate.js` returns a unique `event_id`. Client stores it with the rendered translation so thumbs/share actions can link back.
- `POST /api/telemetry` endpoint (Vercel function) — accepts event payload, writes to Supabase `translation_events` table.
- Supabase row-level security: events readable only by admin role (us), never by users.
- **Queryable from day one** via Supabase SQL editor + `psql`. No dashboard UI in POC — we can run SELECT queries to answer "what's our thumbs-up rate this week."
- Aggregation + dashboards: deferred until we have enough data to warrant them.

### POC checklist for telemetry (option A — minimum viable)
- ⬜ Supabase `translation_events` table + row-level security + sane indexes (session_id, timestamp, confidence_tier)
- ⬜ `/api/voice-translate.js` returns `event_id` on every translation
- ⬜ `/api/telemetry.js` endpoint
- ⬜ Client event emission on translate, thumbs, share, practice-after-fail
- ⬜ "Help improve Kaya" opt-in toggle in settings (default OFF)
- ⬜ Delete-my-data flow (GDPR)

**Deferred (not POC):** weekly aggregation job, admin dashboard, auto-alerting. Just SQL for now.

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
- ⬜ Thumbs UI on translator page (see translation core)
- ⬜ Initial 150-phrase gold standard (`/eval/gold-standard.tsv`) — **needs a native DE eldercare reviewer**
- ⬜ `/eval/run.js` batch eval script
- ⬜ First clustered review of user feedback (after we have 2 weeks of usage)
- ⬜ Document the fine-tune cadence in `/eval/README.md`

---

## tech stack (as-built)

- **Frontend:** vanilla JS + CSS, Web Speech API, `getUserMedia`, localStorage
- **Backend:** Vercel serverless functions (Node.js) in `/api/`
- **Auth:** none yet — localStorage session only
- **Data:** Supabase (waitlist only); session is device-local
- **Email:** Resend
- **Fonts:** Plus Jakarta Sans

**AI / translation / voice / payment stack:** see `PIPELINE.md` — that's the source of truth for STT, translation, glossary, TTS, confidence, and payment, plus the decision log for every engine change.

**User experience & flows:** see `POC-USER-STORIES.md` — persona, screen-by-screen user stories, field definitions, and flow diagram.

---

## how we keep this doc fresh

**Rule:** this doc is the source of truth. Claude's memory is not.

- At the start of every session, Claude reads this file before doing anything else.
- When a POC checklist item changes status, update it in the same PR/change.
- When POC scope itself changes, update this doc **first**, then change the code.
- When a V2 feature gets pulled forward into the POC, move it up from the parking lot.
- If Claude finds the doc disagrees with the code, flag it to the user — don't silently edit the doc to match, because the code might be the bug.
