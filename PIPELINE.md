# Kaya pipeline — the brain

> The "brain" of Kaya: STT, translation, glossary, TTS, confidence, payment.
> `PROJECT.md` tracks *what* we're shipping. This doc tracks *how* the engine works.
> Append to the decision log when any layer changes. Don't rewrite history.
> Last updated: 2026-04-26 (telemetry pipeline + heartbeat monitoring)

---

## current state (as-built)

| layer | engine | where | license | notes |
|---|---|---|---|---|
| STT | Groq Whisper-large-v3-turbo | cloud API | Groq ToS | auto-detects DE/EN |
| Translation primary | Gemini 2.5 Flash-Lite | cloud API | Google ToS | one-shot transcribe+translate path (`voiceViaGemini`) |
| Translation fallback 1 | Groq Llama-3.3-70B | cloud API | Groq ToS | text-only |
| Translation fallback 2 | MyMemory | public API, no key | community | no confidence score |
| Translation fallback 3 | Helsinki-NLP opus-mt-de-en | server-side | Apache 2.0 | last resort |
| Medical glossary | 93 hand-curated DE↔EN pairs | `/api/_lib/translate-prompt.js` | ours | advisory (prompt-embedded) |
| Confidence flag | LLM self-reported, 1–5 scale | in prompt schema | — | no back-translation check |
| TTS | Web Speech API (browser native) | client-side | browser ToS | picks Apple premium / Google neural voices |
| Payment | Paddle (sandbox) | `/pricing.html` | Paddle ToS | **no production keys, no entitlement check** |
| Waitlist | Supabase + Resend | cloud | vendor ToS | outside POC "brain" scope |

---

## decision log (reverse chronological — append on top)

### 2026-04-26 (continued) — UX sweep + patient resume tiles + pricing on home

Same-day follow-up sweep across the live product after founder UX audit. 8+ fixes shipped in 5 commits.

**Patient resume tiles (POC slice).** Dashboard's past-sessions list became clickable resume tiles. Clicking auto-closes any active session (per "just close" decision — no confirm modal at POC) and opens `/app/consent/` pre-filled (initials/lang/gender via URL params). Consent toggle stays empty per GDPR Art 9. Drops switch flow from 5 taps + form to ~3 taps + verify. New `session_started` + `patient_switch` events on `ui_event_type` enum (migration `2026-04-26-06-add-resume-event-types.sql`). POC validation criterion: ratio of `session_started` events with `resumed=true` ≥30% over 1 week / 50 starts. Scope locked in `PATIENT-DASHBOARD-SCOPING.md` (v2 — simplified after founder pushback dropped UUID + 2h window).

**Pricing now lives on the home page.** New `#pricing` section between `#caregivers` and trust strip with full Free vs. Founding Member comparison. `/pricing.html` remains the Paddle-checkout surface; the "Become a founding member" CTA on home links there. Future monthly price corrected to **€29/month** (was €9 — single-source: `pricing.html` lede + scarcity copy + home #pricing + PROJECT.md). Founding card sub trimmed from 3 sentences to 1; features list rewritten to honest free-vs-paid distinction (dropped patient-workspace + offline-mode coming claims that overlapped with already-shipped free features).

**Voice meter "lifetime" (was "this month").** Founder: trial users get 30 minutes total free, not per-month. Copy on dashboard + translator now says "30 free voice minutes (lifetime)". Accumulator never reset, so this matches reality.

**Practice card source-phrase + scoring tightening.** Back face now shows the original German ("You heard" block) above score + meaning. `flip-card min-height` 420 → 560 so Next button doesn't overlap card edge. Scoring rubric (`api/_lib/engines.js` `SCORING_SYSTEM_PROMPT`) tightened — concrete clinical facts (patient identifiers, times, body parts, dosages, severity qualifiers, condition specifics, action specifics) explicitly enumerated as downgrade triggers. Worked example baked into the prompt: missing patient name + time = 50–69 (partial), not 90+.

**Landing UX consolidation.** Hero B1→B2 callout reverted (rubric-bait, not user-bait — same failure pattern as the shipped-then-reverted dashboard founding banner). Term-chips removed from "Medical vocabulary" Why card (decorative crutch — broke consistency with sibling cards). Features grid rebuilt from 4 cards in a 3-col layout (2 empty cells, basic UX miss) to 6 capability-oriented cards in a 2x3 grid: Medical glossary, Dialect-aware, Confidence on every output, Your language, Sub-second, Vocabulary you keep. Nav order corrected — FAQ now before For hospitals (matches page flow, fixes click-flow confusion). Pricing added to nav between Practice and FAQ.

**App + consent cleanup.** Translator footer "Back to kayacare.app" exit-link removed (same dead UX as dashboard, eldercare gate era). Practice page back-to-dashboard moved from footer to a `mode-nav` block under topbar (matches translator pattern). Consent page stripped stale "your name (if you entered one)" copy (form has no name field). Translator end-session `alert()` popup removed (alarming "translations recorded on this device" language for routine local state). Translator thumbs-down ack expanded from "Thanks" to "Thanks — we use this to improve every translation."

**Footer simplification.** Single email in Company column (`hello@kayacare.app`); `partner@` stays as a working alias used by partner section CTA + B2B FAQ. Refund policy moved up in Legal column (was last). Plus added `#pricing` to footer Product col + nav header.

**10 UX hygiene rules now in `CLAUDE.md` (project).** Each tied to a real bug shipped this session: (1) no exit-links in `/app/*` footers, (2) header back-link consistency via mode-nav, (3) stale-copy audit when features change, (4) no alert() for normal events, (5) user-vs-judge filter, (6) pre-flight self-walkthrough on ALL user-facing pages — self-applying clause added, (7) domain-confidence at every entry point, (8) acknowledge user feedback explicitly, (9) sections own distinct claims + numbers single-source, (10) decoration must serve a function or be cut.

**Central memory now has 4 core principles:** solve structurally · long-term product experience trumps short-term wins · simple solutions to real problems beat complex ones long-run · apply codified rules to your own next ship.

**Lessons retro:** see `learnings.md` for full session retrospective — 10 process failures captured with what-we-did-first / should-have-done-first / cost / pattern formatting.

### 2026-04-26 — telemetry pipeline (founder report)

Built the founder-report telemetry layer. Three event categories, four derived views, one heartbeat view. Backs a 5-headline + 5-key-signal + browseable-bottom daily report. Spec lived in `TELEMETRY-SCOPING.md` (now archived under `archive/`); live state in `TELEMETRY.md` §6/§7/§8.

**Three event categories — why three, not one.** `translation_events` (per-translation log: `translated | thumbs_up | thumbs_down | copied | played | shared | translation_failed`; follow-ups link to the originating `translated` row via `parent_event_id`). `ui_events` (9-type enum for landing/onboarding/pricing/consent/language-picker). `event_insert_errors` (best-effort endpoint failures that used to be swallowed). One big table would've coupled schema evolution; three keeps each indexable for its actual query shape and lets retention policies diverge if we ever want them to.

**confidence_tier honesty enum.** Beyond LLM-mapped tiers (`confident | likely | uncertain`), the column accepts three explicit honesty states: `pending` (back-translation queued — will resolve later), `unavailable` (engine never returns confidence), `deferred` (will be retroactively updated). Mapping rule: Gemini/Groq null → `pending`, MyMemory/Helsinki null → `unavailable`. The point: don't silently render a translation with no badge — that reads to the user as "we trust this" which is a lie if we haven't checked.

**`input_text_hash`, no content stored.** sha256 hex of input drives the repeat-within-30s distrust signal without retaining text. Partial index `(input_text_hash, created_at desc) WHERE event_type = 'translated'` makes the lookup cheap. Content capture stays opt-in (toggle not built yet); the metadata-only principle holds.

**Server-side `translated` emission via Edge `waitUntil`.** Client-side emission risks losing rows on tab-close + can't trust engine/duration/glossary fields. Server-side via `_lib/emit-translation-event.js` with `Promise.race(500ms)` fallback for runtimes without `waitUntil`. Per gotcha #18. Cascade-failure catch emits `translation_failed` so trust-gap doesn't lie about reliability.

**`anon_session_id` cookie issued on landing.** `kaya_anon_session_id`: `Path=/`, `Max-Age=1y`, `SameSite=Lax`, `Secure` on https, **NOT HttpOnly** (client JS reads it for emission). Persists pre/post auth — joins anon to authed activity. Server-side helper at `_lib/anon-session.js` reads cookie/body/mints. If `/api/translate` gets no session id, server mints a synthetic one + echoes it on the response so follow-ups still link cleanly (anon_session_synthetic flag).

**Derived views (security_invoker = true).** `user_lifecycle_state` (`never_started | trying | active | fading | lapsed | paid_quiet`) over `translation_events` + `practice_attempts` activity, with the `paid_at + null first_use_at` edge case mapped to `paid_quiet` not `never_started`. `voice_meter_warm` (free-tier in `[22.5, 30)` min — past 30 is a different cohort). `should_have_paid` (≥10 translations + no `paid_at`; threshold is a guess, tune at 4 weeks).

**`pipeline_health` heartbeat.** Per source: `last_seen`, `count_24h`, `avg_daily_7d`, `expected_max_gap`, `flag` (green/yellow/red/unknown). Floor at `avg_daily_7d >= 1` partially suppresses POC noise but ratio rule still trips on small numbers — retune at scale > 50 events/day per source. `event_insert_errors` capture wires every emitter to `logInsertError(source, error, payload)` so silent failures stop being silent.

**`onboarding_skipped` server-side fallback.** SQL function `public.backfill_onboarding_skips()` (service_role-only execute, `revoke from anon, authenticated`) covers backgrounded-mobile cases where `pagehide`/`beforeunload` misses — runs 30-min later, idempotent on `anon_session_id`.

**Process.** Engineering process followed: scoping → 3 parallel build agents → 3 parallel reviewers → fix pass → pre-flight verification → ship. Second review pass skipped at POC scale per scale-aware exception (logged in central memory). Review found 8 blockers / 14 should-fixes / 12 nits; all blockers + should-fixes fixed.

**Production smoke verified end-to-end** at `kayacare.app` (commit `76a32df`). Test user created via Supabase admin → onboarding → translate → thumbs_down → language_picker_tap; every DB row landed correctly with `parent_event_id` linkage, lifecycle classified `trying`. Test user + events deleted post-validation per the new "test data hygiene" practice (in central memory).

**Platform gotchas captured this round:**
- **Vercel preview SSO + bypass token** — projects can have a pre-existing automation bypass token discoverable via `GET /v9/projects/{id}` API. Use as `x-vercel-protection-bypass` header (cleanest); query-string variant 307s and POST bodies drop on redirect.
- **`vercel env add NAME preview` requires git branch in agent mode** — `--yes` doesn't auto-pick "all preview branches" when CLI detects an agent. Fall back to direct API: `POST /v10/projects/{id}/env?upsert=true` with `target: ["preview"]`.
- **`request.postData()` returns null for sendBeacon** in Playwright — verify via response status + URL pattern, not body parsing.
- **Vercel `env pull --environment=production`** still returns empty for encrypted secrets (gotcha #19 from prior session, re-confirmed). Preview pull works (plaintext) — use that for local Supabase REST calls.

### 2026-04-25 (late evening) — deliverability, signup-complete hook, whitelist removal, €5 pricing, GTM prep

Second-half sprint today. Goal: close the email-deliverability loop, make every fresh signup get a welcome without manual intervention, kill the vestigial whitelist gate, drop the founding price to €5 to reduce conversion friction, and restructure the landing to lead with *healthcare professionals* while adding a partner section for hospital buyers.

**Welcome-email rewrite + trigger move.** Welcome email rewritten in plain-person style (From `"Ashish Verma" <hello@kayacare.app>`, subject *Welcome to Kaya!*, no card/button HTML chrome, inline links, P.S. reply-ask, signed Ashish). Trigger moved from *first successful translation* (`mark-first-use.js`) to *post-signup verification* via a new `/api/signup-complete` endpoint. Client calls it from `/app/signup/` in both the OTP-verify and auto-confirm paths, with `keepalive: true` on the fetch so the request survives the subsequent `window.location.replace('/app/')` navigation.

**Edge fire-and-forget bug (5-round root-cause).** Initial `/api/signup-complete` used `sendWelcomeEmail(user.id).catch(() => {})` then returned 200. On Vercel Edge, unawaited promises are killed when the Response returns — so the CAS + Resend call never completed. `welcome_email_sent_at` stayed NULL, no email delivered. This is literally documented as **platform-gotchas memory #18** and we shipped the exact anti-pattern. Fix: `await sendWelcomeEmail(user.id)` before returning. Full post-mortem in `learnings.md`. New project rule in `./CLAUDE.md`: grep platform-gotchas memory before writing code for any of our 5 platforms.

**Admin backfill endpoint.** New `/api/admin-backfill-welcome` — secret-gated (shares `ADMIN_BLAST_SECRET` with the waitlist blast), CAS-guarded, awaits each `sendWelcomeEmail()` so it actually delivers. Supports `dry_run` + `only_email` filters. Used to send welcomes to users who signed up before the signup-complete fix shipped (technoashu+2304, +2203, +0401).

**Whitelist gate removed.** All traces of `checkWhitelisted` + `renderBlocker` + *you're on the waitlist* copy stripped from `/app/signup/`, `/app/signin/`, `/app/` dashboard, and `/app/forgot-password/`. Signed-in + onboarded users land straight on `/app/`. `public.users.whitelisted_at` column + auto-whitelist trigger left intact for history (non-destructive). Signin page additionally gained an **"already signed in"** card when session is detected — two buttons (Continue / Sign out and use a different account) — replacing the silent redirect that previously confused account-switch attempts.

**Price cut €29 → €5 one-time.** Paddle price edited to €5 in-place (Kaya Founding Member product, new `pri_01kq061avbptx7kjmgxyd6jkge`). Swept across pricing.html (meta desc, hero h1, plan card, CTA), welcome-email.js + admin-blast-waitlist.js HTML + text bodies, `PROJECT.md`, `RESEARCH.md`, `SUBMISSION.md`. Copy reframed: *"30 voice minutes a month are free. For €5 one-time, founding members unlock unlimited voice for life + every paid feature we ever ship. First 100 seats, no monthly fee ever."* — reason: pricing under review, POC wanted lower friction to get conversion data. Tracked as a research open-question in `RESEARCH.md`.

**Landing page — healthcare-professional positioning + For-hospitals expansion.** *"Built for healthcare shifts"* → *"Built for healthcare professionals"* (h1, meta titles, og tags, footer tag). Nav link *Pricing* → *For hospitals* pointing to #partner. Partner section expanded from a single-line CTA to a 4-card value grid (safer handovers · faster onboarding · admin+team billing · GDPR-native, EU-hosted). Persona-specific caregiver copy kept in body/features — narrow beneath the broader hero.

**Deliverability fixes.** DMARC added at Cloudflare (`_dmarc.kayacare.app` → `v=DMARC1; p=none; rua=mailto:legal@kayacare.app`). Supabase Auth SMTP sender name set to `Ashish Verma`. OTP + password-reset + magic-link email templates stripped to plain-person style (no card, no button, 30px monospace code block, signed *Ashish*). `List-Unsubscribe-Post: List-Unsubscribe=One-Click` header added to the waitlist blast. Verified with real mailbox: welcome + reset-password both land in Gmail Primary. Spec for OTP templates captured in `DESIGN.md → email visual system`.

**Confidence label rework.** Translator output card: `.conf-pill` (loud uppercase top-row pill, 4 tiers) → `.conf-note` (small secondary text bottom-right, below reasoning, coloured dot, 3 tiers: *confident · likely · uncertain*). Null-confidence engines fall to *uncertain*. Documented in `DESIGN.md → component patterns`.

**Onboarding polish.** Primary-language dropdown defaults to **English** (removed placeholder `— pick one —`, added `selected` to English option). Submit button label *Continue to translator* → *Continue to Kaya*. Session banner on `/app/` dashboard: *No active session* → *No active patient session* + CTA *Start a session →*.

**Pricing page SVG arrow fix + design rule.** Founding-member CTA arrow was rendering at 300×150 (no width/height on inline SVG). Added `.cta-primary svg, .cta-secondary svg { width: 18px; height: 18px; flex-shrink: 0; }`. New hard rule in `DESIGN.md → design rules to stop repeating`: every inline SVG must have explicit width + height via attributes or parent CSS.

**Docs restructure.** Telemetry content pulled out of `POC.md` into a new `TELEMETRY.md` — categorized by event family (auth funnel · signup metrics · practice · payments · waitlist · translation events planned) with canonical SQL queries. `API.md` extended with cross-cutting patterns section (HMAC-via-WebCrypto, CAS update idiom, idempotent INSERT via ignore-duplicates, service-role-vs-anon-key boundaries). `CLAUDE.md` at project root now contains the full engineering-process rulebook (discuss-before-building · scoping with POC · research-before-designing · grep-platform-gotchas-first · parallel build+review agents · user-seat quality bar · learnings.md after shipping) — auto-loads at every session start.

**Submission upgrade.** `SUBMISSION.md` Right-to-Win / Why-Now / Moat rewritten with founder's research — Multiplier operator background (99 countries, 2021–2025), cross-border staffing-corridor advisory (COO-confirmed language-as-primary-churn-driver), 2025 Albanian-nurses study, UKB Bonn / InfoMigrants reference, B1→B2 language-bar change, distribution insight from staffing corridor (pre-arrival cohort 3–12 months out), and documentation-as-expansion-wedge. Rubric impact: Right to Win L1→L4 (+6 pts), Moat L3→L4 (+1), Pain L2→L3 (+2). Current Revenue-track score: ~70 / 176.

---

### 2026-04-25 (evening) — Paddle live + webhook + landing redesign + trial ignition

Shipped today to take Kaya from "POC with sandbox checkout" to "live product open to paying customers." One thread.

**Paddle live** — swapped sandbox token + price ID for live equivalents (`live_3e533c7e...` + `pri_01kpzwbm18b1vq64vbyxyqbk3k`). Dropped `Paddle.Environment.set('sandbox')` (production is Paddle's default). Removed the "Test mode" banner + its CSS. Legal copy in terms.html + refund-policy.html updated to reflect live checkout.

**Paddle webhook** — new `/api/paddle-webhook` edge function. HMAC-SHA256 signature verification against `PADDLE_WEBHOOK_SECRET`, timing-safe compare, 401 on any mismatch. On `transaction.completed`: resolves customer email via Paddle's `/customers` API with `PADDLE_API_KEY`, matches to `public.users` by email, PATCHes `paid_at` + `paid_tier` + `paid_transaction_id`. Always logs event to `public.paddle_transactions` for audit + manual reconciliation of unmatched emails. Idempotent via `event_id` unique constraint — Paddle retries return 200 without double-crediting.

**Welcome email** — on first-translation, `mark-first-use.js` now uses `return=representation` to detect the null→now transition. On true first-use, `welcome-email.js` CAS-claims `welcome_email_sent_at` and fires via Resend. Branded email from `Kaya <hello@kayacare.app>`, three CTAs, founding-member mention.

**Landing redesign** — waitlist/early-access framing removed entirely. Hero CTAs now "Get started" + "Sign in". New sections: "Why Kaya, not Google Translate?", practice-mode callout, hospitals/care-providers partner section with `partner@kayacare.app`. GDPR badge (text, not fake cert). FAQ updated. Healthcare-specialist positioning throughout. Voice-cloning claim that we don't ship was rewritten to "Natural voice output" (honest).

**Paid-state pricing** — signed-in paid users see "You're a founding member → Open dashboard" instead of the checkout CTA. Lazy `supabase-js` import to avoid bundle cost on unauthenticated pageviews.

**Waitlist blast** — new `/api/admin-blast-waitlist` endpoint, secret-gated via `ADMIN_BLAST_SECRET`, idempotent via `blast_sent_at` column. Sent to 15 members on first fire, 0 failures.

**Doc restructure** — split monolithic `PROJECT.md` into: master `PROJECT.md` (thin, ~92 lines), `POC.md` (scope + checklist), `API.md` (endpoint reference), `DESIGN.md` (system + pages), `RESEARCH.md` (persona + competitive + SOM).

**Platform gotchas learned today:**
- **Vercel `env pull --environment=production` returns empty values** for encrypted secrets (security change). Must use dev env for local tests; prod values only available to the deployment runtime.
- **Paddle notification destination ID ≠ signing secret.** Both on the same page; founder sent the wrong one initially. Signing secret starts with `pdl_ntfset_...`.
- **Supabase auto-confirm=ON means no signup OTP email is sent.** Users expecting a confirmation email won't get one; signup immediately returns a session. Our client code already handled both states.
- **Paddle live token can't charge against a sandbox price ID** — the price must be re-created in the live catalog.

### 2026-04-25 — auth pivot to email+password, whitelist gate, Resend SMTP

Pivoting the signin story after user testing. OTP-only felt clunky — Supabase default sender looked like bot-spam, copying the code from mobile email was fiddly. Also, for POC we want control over who gets access (early-access model, hand-curated).

**Auth:** standard **email + password** as primary login. OTP demoted to password-reset / email-verification only. See US-1 in `POC-USER-STORIES.md`.

**Deliverability:** Supabase Auth now routes all transactional emails through **Resend via custom SMTP**. Sender becomes `Kaya <hello@kayacare.app>` — same identity already used by the waitlist emails. Operator action: configure SMTP in Supabase Dashboard → Project Settings → Auth → SMTP Settings (host `smtp.resend.com`, port `465`, user `resend`, pass = Resend API key).

**Email template:** the minimal template (huge monospace code as first readable line, no images, no tracking pixels) replaces the decorative one. Code is always copy-paste friendly on any mail client.

**Whitelist gate:** new `public.users.whitelisted_at` column. Signin blocks non-whitelisted users with a "You're on the waitlist" screen. Whitelisting is manual SQL by the operator for POC (no admin UI).

**Why not 4-digit PIN (founder's first idea):** security floor too low (10k combos, brute-forceable) + still requires OTP at setup for email verification, so the OTP step isn't removed, just moved. Email+password is the standard pattern users already know; OTP becomes the fallback.

**Why not Google SSO (was on the table):** founder chose to skip for now. Email+password covers the main pain. SSO can come later if drop-off data shows it's still too high.

**Wispr:** credits exist but no public dev API is documented on wisprflow.ai. Consumer dictation desktop app. **Parked** until founder surfaces the onboarding doc that explains what the credits actually unlock. If there's a private-beta STT API, it would slot in as a primary STT option or a quality fallback to Groq Whisper.

### 2026-04-24 (latest+2) — email OTP signin shipped

Built to unlock the GrowthX Revenue rubric's biggest parameter (signups, 20x weight, 80 pts).

**Stack:** Supabase Auth (built-in OTP via email provider), `@supabase/supabase-js@2` loaded from `esm.sh` CDN on the client — no bundler.

**Flow:** `/app/signin/` → email → 6-digit code → `verifyOtp` → session in localStorage (SDK default) → redirect to `/app/consent/` (or `/app/` if patient session already exists).

**Schema:** `supabase/2026-04-24-add-users-and-first-use.sql`. New `public.users` table (linked to `auth.users`). DB trigger auto-creates the row on signup. `first_use_at` column gets flipped server-side by `/api/translate` + `/api/voice-translate` after a successful call. Submission metric view: `public.signup_metrics`.

**Signup counting rule:** a row in `public.users` counts as a signup only when `first_use_at` is non-null — matching the rubric's *"email + first-use event"* definition. Idempotent via PostgREST filter `first_use_at=is.null` on the PATCH.

**Public config pattern:** `/api/config` returns `{ supabaseUrl, supabaseAnonKey }` so the client bootstraps Supabase without keys committed to git. Anon key is a "publishable" key — browser-safe, protected by row-level security on every table.

**Explicitly not built (time):**
- Password option — OTP-only, per founder's call (mobile UX, no reset flow).
- Welcome / onboarding screen — signin → consent → translator is the onboarding.
- Native-language picker, German-level picker — deferred to V2.
- Resend-based deliverability for OTPs — using Supabase default for now; post-submission wire SMTP through Resend for better inbox placement.
- Per-request token refresh — token captured at page load, relies on Supabase SDK's `autoRefreshToken`. Edge case: 1hr+ open tab can have stale token in JS memory; translation still works, first-use logging silently no-ops. Acceptable for POC.

### 2026-04-24 (latest+1) — quality improvement loop

Two tracks, complementary:

**User signal (real-time):** thumbs up/down on every translation. Low-friction UX. Thumbs-down can optionally surface a correction field. Ties back to the specific translation via `event_id` returned from `/api/voice-translate.js`.

**Gold standard eval (batch):**
- `/eval/gold-standard.tsv` — ~150 DE↔EN eldercare phrase pairs, hand-verified by a native German reviewer. Committed to repo, versioned.
- `/eval/run.js` runs the current pipeline over the set, produces a quality score (exact match + semantic similarity + medical-term retention).
- Doubles as a **regression test**: run before and after every glossary/prompt change, ship only if score improves.

**Fine-tune loop:** bi-weekly (or per-release) batch job.
- **Scope clarified: glossary + prompt updates, not model weight training.** If we ever go to model fine-tuning, it's a new major decision.
- Source data: telemetry (thumbs-down, low-confidence, validator misses, back-translation divergence).
- Process: cluster failing phrases → human review top 20 → edit glossary/prompt → regression test → ship.
- Every release that ships a fine-tune update gets a decision-log entry here explaining what cluster drove the change.

**Telemetry pipe confirmed as option A (thin, queryable).** No dashboard in POC. Supabase SQL editor is the query surface. Aggregation + dashboards deferred.

**Open dependency:** the gold standard needs a **native German speaker with eldercare context** to curate. Founder to source — without this, regression tests are meaningless.

### 2026-04-24 (latest) — telemetry + confidence honesty principle

Two decisions tied together:

**Telemetry:** quality metrics live in `PROJECT.md` "success metrics." They're only measurable if we capture events. Plan:
- Metadata-only events by default (confidence tier, divergence, engine, timestamps — no content)
- Content-level capture is opt-in ("help improve Kaya" toggle, default OFF)
- Event pipe: `POST /api/telemetry` → Supabase `translation_events`
- Weekly aggregation job produces success-metric numbers

**Confidence honesty principle** — applies to any quality check (confidence score, back-translation, validator lookup), not just offline:

> When a quality check can't be run for *any* reason, the UI says so explicitly. It does not silently show a translation with no badge. Possible states: `pending`, `unavailable`, `deferred`.

Specific case raised by user: in offline mode (V2), back-translation confidence can't run. UI must surface `pending` and the check must run retroactively on reconnect, updating the badge. Same principle already applies today to the MyMemory fallback (no confidence → labeled "Backup translator — double-check").

Why this matters: silently hiding a confidence badge reads to the user as "we trust this translation," which is a lie if we haven't checked. In eldercare that lie has real downside.

### 2026-04-24 (later) — glossary scale-up + back-translation + offline deferred

Decisions made after reviewing 7 candidate medical-term libraries:

- **Glossary target: ~1000 pairs.** 93 existing + ~900 filtered from **MeSpEn_Glossaries EN-DE** (CC-BY 4.0, ~19k pairs, pro-translator sourced). Filter criteria: eldercare-relevant — ADLs, symptoms, vitals, common meds, conditions, body parts, emergency phrases. Drop surgical, oncology, rare disease.
- **Server-side validators: glutanimate DE + EN wordlists + ICD-10-GM.** Used only for "is this output a known medical term?" post-translation check. **Never shipped to the client.** Live in `/api/_lib/validators/` (to-be-created).
- **GPL-3 status:** glutanimate wordlists are GPL-3. Assumed OK for now, lawyer check in progress. Server-side-only usage pattern (never bundled to client) is the conservative interpretation that probably avoids copyleft. If lawyer says not OK, swap to CC-BY / MIT-licensed alternatives or drop validators entirely.
- **Back-translation confidence: IN scope for POC.** Implementation: after primary translation (DE→EN), run EN→DE back-translation with a different model (Groq Llama, not Gemini). Compare semantic similarity. High divergence → flag low confidence. Run async so user sees primary translation immediately, confidence badge updates when back-translation returns.
- **Offline mode: OUT of POC scope, IN for main product.** The WASM pipeline (whisper.cpp + Helsinki + Piper) is deferred. Revisit engine choices when building offline — the landscape may have changed by then (better WASM Whisper, better mobile models, WebGPU maturity).

### performance plan for the 1000-pair glossary

Scaling from 93 to 1000 pairs takes the system prompt from ~1.5k to ~16k tokens per request. Performance plan to keep translations feeling instant:

1. **Gemini implicit caching (automatic, free)** — same system-prompt prefix across requests is cached automatically. After the first request of a session, the 16k glossary tokens cost ~75% less and return faster. **This is the primary lever.**
2. **Stable prompt ordering** — glossary + system instructions go *before* the variable user input. This is what lets caching work. No glossary string interpolation.
3. **Explicit context caching API (Gemini)** — consider if implicit caching isn't enough. Manually cache the glossary with a long TTL (hours), reference it by ID in each request. Reduces both cost and latency further, adds complexity.
4. **Session warmup** — fire a tiny request (e.g., translate "hallo") when the user lands on the translator page, before they speak. Primes the cache so their first real translation is fast.
5. **Back-translation runs async** — show primary translation immediately, update confidence badge when back-translation returns (~300–500ms later). User doesn't wait for the check.
6. **Streaming output** — if Gemini returns tokens as they're generated, render them live. First-token latency matters more than total latency for perceived speed.
7. **Fallback: dynamic subset selection** — only if metrics show the 16k prompt still hurts. Detect keywords in input, load only ~100 most-relevant glossary pairs. Adds engineering complexity; skip unless needed.

Priority: 1, 2, 4, 5, 6 now. 3 if needed. 7 only if metrics demand it.

### 2026-04-24 — drift from the 2026-04-23 starting plan

Starting plan (the stack we wrote down before building) lived in the scoping doc. Every layer moved in the first 24 hours of building. Here's what changed and why. **Reasons marked `(guess)` are my inference from code — founder to confirm.**

#### STT: whisper.cpp WASM (in-browser) → **Groq Whisper-large-v3-turbo (cloud)**
- dropped: `@xenova/whisper-web` + `whisper-small` running locally in the browser
- why (guess): WASM bundle size + cold-start latency on mobile browsers was the likely blocker. Groq API is faster and uses a bigger model (large-v3-turbo > small).
- tradeoff we accepted: requires internet. The "offline fallback" goal from the original plan is deferred.

#### TTS: Piper WASM → **Web Speech API (browser native)**
- dropped: Piper WASM voices bundled into the app
- why (guess): Piper WASM bundle is several MB per voice. Browser-native `speechSynthesis` gives us Apple/Google neural voices for free with zero bundle cost.
- tradeoff: voice quality/consistency varies by device. iPhones with Siri voices = excellent. Old Android = robotic.

#### Translation primary: Gemini 1.5 Flash → **Gemini 2.5 Flash-Lite**
- why: 2.5 Flash-Lite is newer, cheaper, and faster than 1.5 Flash for this task shape.
- note: still the 1M-token context window, so the "paste glossary into system instructions" plan still holds.

#### Translation fallback: Helsinki-NLP WASM (in-browser) → **Groq Llama-3.3-70B (cloud) + MyMemory + Helsinki server-side**
- dropped: Helsinki running in-browser via WASM
- why (guess): same reason as STT — WASM bundle + mobile cold start. Quality of opus-mt on medical German was also probably underwhelming.
- added: Groq Llama-3.3 as first fallback (text-only, fast). MyMemory as free third tier. Helsinki now runs server-side as last resort, not in-browser.
- tradeoff: entire pipeline is online-only now.

#### Glossary source: IATE + MeSH German + SNOMED CT GPS (500–1000 terms) → **93 hand-curated pairs in code**
- dropped: semantic key-value store sourced from EU/NIH medical vocabularies
- why (guess): integration complexity — IATE and MeSH are both big, heterogeneous, and licensing-gated in various ways. SNOMED CT requires a separate license. Hand-curating 93 high-frequency eldercare terms was faster and cleaner for POC.
- tradeoff: coverage is narrow. See "medical-term libraries — evaluation" below for what to add.

#### Confidence: structured output + back-translation fallback → **structured output only**
- dropped: back-translation as a sanity check when using Helsinki
- why (guess): not built yet, not rejected.
- flag: this is one of the top translation-quality gaps. See `PROJECT.md` "known quality issues."

#### Payment: LemonSqueezy / Paddle (undecided) → **Paddle (sandbox)**
- why: picked one to move forward. Not live yet — no server-side entitlement check, no production key.

---

## past rejected approaches (do not revisit without new info)

From the original scoping doc and from the last 24 hours:

- **Hunspell Medical** — spell-check only, no translations. Not a glossary source.
- **Medipedia** — scraping / TOS issues.
- **German Specialist Lexicon** — IATE + MeSH already covered the scope, didn't add value.
- **DeepL** — considered as translation primary, dropped for free-tier quota limits.
- **Local WASM pipeline (whisper.cpp + Helsinki + Piper all in-browser)** — dropped for bundle size + mobile cold-start latency. Revisit only if offline mode becomes a hard requirement.

---

## medical-term libraries — evaluation (2026-04-24)

Evaluated against Kaya's use case: **caregiver translation in eldercare, not clinical coding.** The question isn't "can we get more terms" — it's "does this help caregivers translate the everyday medical language they actually hear."

| source | what it is | size | de↔en pairs? | license | verdict |
|---|---|---|---|---|---|
| **MeSpEn_Glossaries** (EN-DE) | bilingual medical glossary from pro translators, TSV format | ~19,304 pairs | ✅ yes | CC-BY 4.0 | **🟢 add** — best find. Commercial-safe, substantial, direct pairs. |
| **glutanimate/wordlist-medicalterms-de** | plain German medical word list | 6,532 terms | ❌ no translations | GPL-3 | 🟡 use for validation only, not as glossary. GPL-3 is a licensing risk if bundled into the app — use server-side as a lookup. |
| **glutanimate/wordlist-medicalterms-en** | plain English medical word list | 98,119 terms | ❌ no translations | GPL-3 | 🟡 same — validation use only, same GPL-3 caveat. |
| **ICD-10-GM** (BfArM) | German diagnosis codes, official | tens of thousands | ❌ German only | terms-of-use required | 🟡 validation only. Good for "is this a real German diagnosis term" check, not translation. |
| **GGPOnc** (JULIELab) | German oncology corpus, annotated | corpus, not glossary | ❌ | access via DKG request | ⬜ skip. Wrong domain (oncology), wrong shape (NLP training corpus), access is gated. |
| **SNOMED-in-5-minutes** (IHTSDO) | tutorial for SNOMED APIs | — | — | tutorial Apache 2.0; SNOMED itself license-gated | ⬜ skip. Not data. SNOMED CT access requires separate licensing. |
| **toddy15/medicalterms** | archived German medical terms, moved to Codeberg | unknown from GitHub | unclear | unclear | ⬜ skip. Archived 2023, upstream of glutanimate's fork. Use glutanimate instead. |

### the honest take

**Only MeSpEn moves the translation-quality needle.** The rest are either word lists (not translations), wrong domain (GGPOnc), or license-gated (SNOMED).

### recommended action

1. **Pull MeSpEn EN-DE** (~19k pairs, CC-BY 4.0).
2. **Do NOT dump all 19k into the prompt** — LLM context pollution + wrong-sense matches will hurt quality more than they help. The 1M-token window makes it *possible*, not *advisable*.
3. **Filter down to ~400–500 eldercare-relevant pairs** to join the existing 93. Filter by matching against: ADLs, symptoms, vitals, common meds (ATC), common conditions, body parts, emergency phrases. Drop surgical, oncology, rare-disease terms.
4. **Use glutanimate DE wordlist + ICD-10-GM server-side as validators, not glossary.** After translation, check: does the German output contain terms from these lists? If yes → confidence boost. If the output has a term that looks medical but isn't in any list → flag.
5. **GPL-3 caveat:** glutanimate wordlists are GPL-3. Using them server-side as a runtime lookup dictionary is probably fine (similar to linking, not distributing). Bundling them into the client would trigger GPL's copyleft. Confirm with legal before shipping. **MeSpEn is CC-BY 4.0 — safe.**

### where the real quality ceiling is (pushback)

More glossary terms is not the main lever. Kaya's biggest translation-quality wins are probably:

1. **Transcription confidence threshold** — if Groq Whisper can't confidently hear the audio, don't translate at all; ask the user to repeat. Current pipeline translates whatever text comes out of Whisper, even if the STT was wrong.
2. **Back-translation validation** — translate DE→EN, then back EN→DE with a second model, compare. If divergence is high, flag low confidence. Catches the "Fieber → fire" class of errors that LLM self-reported confidence won't catch.
3. **User-verified glossary (crowd-source over time)** — let caregivers thumbs-up / thumbs-down translations. High-agreement pairs get promoted into the canonical glossary. This compounds over months and becomes our moat.

Adding 500 MeSpEn-sourced pairs is easy and probably a 10% quality win. The three items above are probably 30–50% each. Prioritize accordingly.

---

## open questions (for user)

All original questions resolved 2026-04-24:

1. ~~Was offline-capable a core goal?~~ → **Out of POC, in for main product.** WASM pipeline is deferred.
2. ~~Back-translation confidence now or post-POC?~~ → **Now, in POC.** Implementation: async, separate model.
3. ~~Glossary size — 400 or 1000?~~ → **~1000 pairs.** 93 existing + ~900 from MeSpEn filtered to eldercare.
4. ~~GPL-3 legal check — blocker?~~ → **Not a blocker.** Assumed OK while lawyer reviews; constrained to server-side-only usage pattern for safety.

New open questions:

- At what point do we measure translation quality end-to-end? (We're piling up quality mechanisms — glossary, back-translation, validators — but no telemetry yet to tell us which ones are actually helping.)
- Is the async back-translation UI acceptable (translation shown, confidence badge updates 300–500ms later), or do users need confidence before seeing anything?

---

## how to update this doc

- **Add a new entry to the decision log** any time STT, TTS, translation engine, glossary source, confidence approach, or payment provider changes.
- **Date every entry.** Dates are how we detect "wait, when did we swap that?"
- **Reasons must be real.** "We changed it" is not a reason. "We changed X because Y happened" is.
- **Move rejected options into the past-rejected list** so we don't re-evaluate them in a future session.
- **Update the current-state table at the top** whenever a layer changes.
