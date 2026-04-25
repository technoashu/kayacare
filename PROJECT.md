# Kaya — source of truth

> **Read this first in every session.** Update it when we ship a milestone or change scope.
> If something here disagrees with the code, the code wins — fix this doc.
> Last updated: 2026-04-26 (telemetry pipeline + UX sweep + patient resume tiles + pricing on home + GTM next)

---

## 🟢 next up when we return — GTM

Kaya is live, pricing is €5 one-time, welcome emails auto-fire, and the whitelist gate is gone. Product side is ready. **The immediate next task is distribution — driving real signups and founding-member conversions.**

**Rubric state (Revenue track, 176 base):** ~70 pts as of break. See `SUBMISSION.md` for the three rubric sections that were just upgraded (Right to Win → L4, Moat → L4, Pain → L3).

**Constraint confirmed on 2026-04-25:** the staffing-partner blast to their candidate pool — the highest-yield single move — is **not happening**. Ceiling without that corporate channel is ~100–125 / 176, not the 150–165 we discussed if Move 1 had fired. Moves below are re-ranked for that reality.

**GTM — revised top 5 moves, by points-per-hour:**

1. **Founder LinkedIn post** — the unfair advantage isn't gone, just now personal instead of corporate. Ashish has Multiplier (99-country operator bg) + cross-border staffing-corridor advisory (COO-confirmed language-is-primary-churn). A 150-word founder post on his own profile gets domain-authority reach without needing anyone else to press send. Primary distribution move now.
2. **Direct WhatsApp to individual contacts** — not a corporate blast, but 1:1 messages to known caregivers, nursing-school contacts, and specific people at staffing partners (non-official outreach). High conversion rate, warm recipients.
3. **Facebook + Reddit broadcast** — *Indian Nurses in Germany*, *Filipino Caregivers Deutschland*, *Pflegekräfte International*, r/germany + r/nursing international threads. Personal-voice post, single link.
4. **3 caregiver interviews from the 15-member waitlist** — unlocks pain severity L3 → L4 (+4 pts), adds real caregiver quotes to `SUBMISSION.md`. Founder owns the outreach.
5. **L5 product polish + dashboard CTA banner** — auto-demo translation on first translator load (*Frau Schmidt hat Atemnot* → audio + confidence dot + medical pills, before user touches mic), plus sticky *"Lock in €5 lifetime — first 100 seats"* banner on `/app/` dashboard (hidden when `paid_at` is set). +8 pts from product quality L4→L5. Drives €5 conversions from existing signups — adds revenue-generated pts.

**Sequence for 24 hours (no Move 1 corporate blast):**

1. **Hour 0–1** (you): write the LinkedIn post, WhatsApp 5 waitlist members for 15-min interview calls. **(me)**: start L5 first-use auto-demo + dashboard €5 banner.
2. **Hour 1–4** (you): LinkedIn goes live, run the interviews that said yes, check signups via `select count(*) from public.users`. **(me)**: deploy banner + auto-demo + founding-member # in welcome email.
3. **Hour 4–8** (you): Facebook group posts (one per 20 min) + Reddit. **(me)**: on call for bugs.
4. **Hour 8–10** (you): DM triage, update `SUBMISSION.md` with interview quotes.
5. **Hour 10–18**: sleep.
6. **Hour 18–20** (you): second round LinkedIn re-share / comment bump, additional WhatsApp outreach, second interview batch if needed.
7. **Hour 20–23** (you): paste SQL outputs into `SUBMISSION.md`, verify every L4+ claim has evidence attached. **(me)**: final deploy + link-check.
8. **Hour 23–24** (you): submit.

**Founder-owned blockers:**
- LinkedIn post draft + press publish (Move 1).
- WhatsApp 5 waitlist members to line up 15-min interview calls (Move 4).
- Paste SQL outputs into `SUBMISSION.md` before submitting.

**Parked / dropped:** staffing-partner corporate blast — not happening this sprint.

---

## what kaya is

Kaya is a real-time **German ⇄ English translation web app for caregivers** working in German elderly care homes — built for non-native speakers at roughly A1–B2, with medical context, dialect handling, and a practice mode their B1 course didn't cover.

---

## who it's for

Migrant caregivers in Germany — imported from India, Philippines, Indonesia, Morocco, Tunisia, Latin America, Hungary, Poland, Brazil. They assist doctors and nurses at home visits or in hospital facilities. Generally young, often in a ladder role. They've taken German courses but struggle with medical vocabulary, regional dialects, and elderly speech patterns. Mobile-web users, often one-handed, mid-shift.

Google Translate fails them because it has no medical context, no dialect handling, and no patient-level workflow. See `RESEARCH.md` for persona + workforce context, and `COMPETITORS.md` for deep-dive teardowns of direct competitors (Care to Translate etc.).

---

## pricing + business model

Freemium: free tier (30 voice minutes / month) → **€2/month** upgrade once retention is proven. **€5 one-time founding-member plan** for the first 100 early supporters (pricing under review). Paddle handles checkout. No credit-card trial gating — the whole app is usable on the free tier.

---

## state as of now — POC is live, open to paying customers

As of 2026-04-25 evening, Kaya is **live at https://kayacare.app with real paid checkout**. Waitlist blast sent to the 15 members. Everything in `POC.md` reflects that live state.

**what's shipped + working today:**
- Auth (email + password + forgot-password with recovery-link auto-jump)
- **Whitelist gate removed** (2026-04-25 late evening) — Kaya is openly available post-launch. `public.users.whitelisted_at` column kept for history, no code enforces it. Signed-in + onboarded = dashboard access.
- Post-login dashboard at `/app/`, translator at `/app/translator/`, practice v2 at `/app/practice/` (flip-card + server-persisted scores)
- Onboarding with skip-for-now; **English pre-selected** as primary language; "Continue to Kaya" button. Signin drop-off telemetry table + funnel view.
- Output language picker v2 (English + German featured pills + searchable rest)
- Sarvam TTS (primary) + ElevenLabs fallback
- **Paddle live checkout at €5** (price ID `pri_01kq061avbptx7kjmgxyd6jkge`). Signed webhook → `paid_at` / `paid_tier` on `public.users`.
- Pricing page paid-state (signed-in paid users see "You're a founding member")
- **Plain-person welcome email** (from *"Ashish Verma" <hello@kayacare.app>*, subject *Welcome to Kaya!*) fires on signup-verify via `/api/signup-complete` — CAS-guarded + `await`-corrected for Edge runtime. Lands in Gmail Primary.
- **`/api/admin-backfill-welcome`** endpoint — secret-gated, CAS-guarded sweep for any `public.users` row with `welcome_email_sent_at IS NULL`. Manual one-shot + fallback.
- **Plain-person waitlist blast** (same `Ashish Verma` From, rewritten copy, List-Unsubscribe-Post header)
- **OTP + password-reset templates stripped** to plain text + monospace code (Supabase Auth → Email Templates). SMTP sender name set to `Ashish Verma`. DMARC live on `kayacare.app`.
- Landing page: **healthcare professionals** positioning throughout (hero/meta/footer), "For hospitals" nav link → #partner section with 4 value-prop cards. "Get started" CTA. GDPR badge.
- Confidence label moved bottom-right of translation card, 3-tier `confident / likely / uncertain` with coloured dot.
- Session banner label: "No active **patient** session" (was just "No active session")
- Signin page shows **"already signed in"** card (continue / switch account) instead of silently redirecting to `/app/`
- Email aliases live on Cloudflare Email Routing: `hello@`, `partner@`, `legal@kayacare.app` → forward to `ashish.an.verma@gmail.com`
- **Telemetry pipeline shipped (2026-04-26)** — `translation_events` + `ui_events` tables, `/api/telemetry` + `/api/ui-event` endpoints, `kaya_anon_session_id` cookie issued on landing, thumbs UI on translator featured card with optional inline correction, derived views (`user_lifecycle_state`, `voice_meter_warm`, `should_have_paid`), `pipeline_health` heartbeat, `event_insert_errors` capture. Confidence honesty enum (`pending` / `unavailable` / `deferred`) live. Cascade-fail emits `translation_failed` so trust-gap doesn't lie about reliability. Backs the founder report (5 headlines + 5 key signals + browseable bottom). Build brief archived at `archive/TELEMETRY-SCOPING-2026-04-26.md`; live state in `TELEMETRY.md` §6/§7/§8; operational queries in `waitlist/supabase/monitoring.sql`. Production smoke (commit 76a32df) verified end-to-end on `kayacare.app`.
- **UX sweep + patient resume tiles + pricing on home (2026-04-26 continued)** — Same-day follow-up sweep responding to founder UX audit (8+ items across 3 rounds of screenshots).
  - Patient resume tiles on dashboard — last-3-patients deduped by initials, click auto-closes active session and opens consent pre-filled (initials/lang/gender via URL params, consent toggle stays empty per GDPR Art 9). Drops switch flow from 5 taps + form to ~3 taps + verify. POC validation: ratio of `session_started` events with `resumed=true` ≥30% over 1 week / 50 starts. Migration `2026-04-26-06-add-resume-event-types.sql` adds `session_started` + `patient_switch` to `ui_event_type` enum (apply to Supabase before telemetry rows land cleanly). Scope in `PATIENT-DASHBOARD-SCOPING.md`.
  - Pricing now lives on the home page (`#pricing` section, between `#caregivers` and the trust strip) — full Free vs. Founding Member comparison so customer doesn't navigate away. `/pricing.html` remains the Paddle-checkout surface; "Become a founding member" CTA on home links there. Future monthly price set to **€29/month** (was €9/month — corrected). Founding plan card and free plan card show honest free-vs-paid distinction.
  - Voice meter copy fixed: "30 free voice minutes (lifetime)" — was "this month" but the accumulator never reset. Founder direction: trial users get 30 minutes total free, not per-month.
  - Practice card: original German phrase now visible on the back face ("You heard" block) so the answer-card stays connected to the prompt. `flip-card min-height` 420 → 560 so the Next button doesn't overlap the card edge. Scoring rubric (`api/_lib/engines.js`) tightened — concrete clinical facts (patient names, times, body parts, dosages, severity qualifiers) explicitly named as downgrade triggers; missing 2+ facts now scores 50–69 (partial), not 90+.
  - Landing: features grid rebuilt to 6 cards (Medical glossary, Dialect-aware, Confidence on every output, Your language, Sub-second, Vocabulary you keep) — fills the previously-broken 3+1 grid layout. Term-chips removed from Why card (decorative crutch). Nav order corrected (FAQ before For hospitals, matches page flow). Single email in footer (`hello@`); refund policy moved up in Legal column. Hero B1→B2 callout reverted (rubric-bait, not user-bait).
  - 10 UX hygiene rules now live in `CLAUDE.md` — each tied to a real bug we shipped and caught this session.
  - Central memory has 4 core principles: solve structurally · long-term experience trumps short-term wins · simple solutions to real problems beat complex ones long-run · apply codified rules to your own next ship.

**what's still open (prioritized):**
- **GTM distribution push** — see "next up" section at top.
- Back-translation confidence check (pairs with `confidence_tier='pending'` → retroactive `confident`/`uncertain` update)
- Server-side medical-term validators (glutanimate + ICD-10-GM)
- WhatsApp / email share buttons on output (`shared` event_type already in enum, ready to wire)
- Gold-standard eval dataset (native-DE reviewer required)
- Scale glossary from 93 → ~1000 via MeSpEn filtered
- L5 product polish: auto-demo on first translator visit, "founding member #N" welcome text

**60-min idle logout:** parked, dropped from POC scope (2026-04-25).

---

## roadmap — what's next

Priorities beyond the POC checklist in `POC.md`:

1. **Translation quality loop** — telemetry pipe + thumbs UI + `/api/telemetry` shipped 2026-04-26. Remaining: gold-standard eval set (needs native-DE eldercare reviewer) + back-translation confidence check (retroactively flips `pending` → `confident`/`uncertain` via the deferred-update path). Without these we can't tell a regression from noise.
2. **Medical-term validation** — back-translation confidence check + glutanimate/ICD-10-GM validators. Catches the "Fieber → fire" class of error that LLM self-reported confidence misses.
3. **Glossary scale-up** — 93 → ~1000 pairs via filtered MeSpEn. Plan in `PIPELINE.md`.
4. **Feature gating on `paid_at`** — app features currently aren't gated; pricing page hides the CTA but that's it. Close the loop for real monetisation.
5. **User interviews** — 3+ before making any claim about pain severity beyond "waitlist signal." See `RESEARCH.md` open questions.

---

## doc map

- [`POC.md`](./POC.md) — POC scope, checklist, success metrics, telemetry, quality improvement loop
- [`POC-USER-STORIES.md`](./POC-USER-STORIES.md) — screen-by-screen user flows (US-1 through US-12)
- [`API.md`](./API.md) — endpoint reference for `/waitlist/api/*`
- [`TELEMETRY.md`](./TELEMETRY.md) — what we measure, tables + views, event categories, canonical SQL queries
- [`DESIGN.md`](./DESIGN.md) — design system (typography, palette, components) + page inventory
- [`RESEARCH.md`](./RESEARCH.md) — persona, pain evidence, SOM math, open research questions (high-level competitive notes only — deep dives live in `COMPETITORS.md`)
- [`COMPETITORS.md`](./COMPETITORS.md) — per-competitor teardowns (features, UX, gaps, Kaya openings). Refer here when sizing a feature against a named competitor, writing GTM copy that positions against one, or deciding if a differentiator is actually differentiated.
- [`PIPELINE.md`](./PIPELINE.md) — engineering decision log (STT, translation, glossary, TTS, payment)
- [`SUBMISSION.md`](./SUBMISSION.md) — GrowthX AI Weekender submission evidence
- [`learnings.md`](./learnings.md) — per-session retrospectives
- [`eval/references.md`](./eval/references.md) — external reference corpora

---

## how we keep this doc fresh

**Rule:** this doc is the source of truth. Claude's memory is not.

- At the start of every session, Claude reads this file before doing anything else.
- When a POC checklist item changes status, update it in the same PR/change.
- When POC scope itself changes, update this doc **first**, then change the code.
- When a V2 feature gets pulled forward into the POC, move it up from the parking lot.
- If Claude finds the doc disagrees with the code, flag it to the user — don't silently edit the doc to match, because the code might be the bug.
