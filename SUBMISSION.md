# Kaya — GrowthX AI Weekender submission

> Track: **Revenue**
> Live product: https://kayacare.app
> Contact: hello@kayacare.app

---

## the product

Kaya is a real-time German ⇄ English translator built for the medical vocabulary caregivers actually use on shift. You speak (or type) in one language, you get back big-bold translated text plus read-aloud in the other, with a confidence label so you know whether to trust it. It's for non-native German-speaking caregivers in German eldercare homes — people whose B1 course didn't cover *Dekubitus*, *Harndrang*, or Bavarian vowel drift.

---

## the pain

**Who feels it:** migrant caregivers working in German eldercare — sourced from India, the Philippines, Indonesia, Morocco, Tunisia, Latin America, Hungary, Poland, and Brazil. Functional German (A1–B2). Primary languages often Hindi, Tamil, Tagalog, Cebuano, Arabic, or Spanish. Mobile-web users, often one-handed, mid-shift.

**Frequency:** every shift. A caregiver doing a morning round with 6–10 elderly patients hits medical terms, dialect, and elderly speech patterns continuously. Handover alone is a 15-minute stream of clinical German.

**Severity:** real. A mistranslated medication instruction, a misheard symptom (*Atemnot* vs *Atemrot*), or a missed *Schmerzen bei Wasserlassen* is a clinical miss with clinical consequences. The dignity cost is equally real — elderly patients get frustrated, caregivers get embarrassed, trust in the relationship decays.

**What they do today:**
- **Google Translate** — no medical context; mistranslates things like *Fieber* → *fire* when audio is shaky.
- **DeepL** — better general quality, but no dialect handling, no elderly-speech robustness.
- **Ask a colleague** — slow, interrupts them, embarrassing.
- **Guess** — worst option, still common.

**Honest gap:** no in-person interviews yet. The signal so far is the waitlist — self-selected entries from the target persona (verifiable via `public.waitlist`). Per the rubric this caps pain-severity at L2–L3 without quotes. Founder to run 3+ interviews before judging.

---

## som (bottom-up math)

Germany's care workforce (*Pflegekräfte*) is ~1.6M (BMAS, 2023). Non-native German speakers are a growing share — the government actively recruits internationally. Credible range for non-native share is 15–20% in 2026, trending up.

- Serviceable target users (Germany, 2026): **~300,000** non-native caregivers
- ACV: €2/month → **€24/year** (founding-member plan €5 one-time also live for the first 100 seats; pricing under review)
- **SOM = 300,000 × €24 = €7.2M/year ≈ ₹65 crore/year**

Per the Revenue rubric this lands at **L4** (₹10 cr to ₹1,000 cr, math shown).

**Beachhead:** Indian + Filipino caregivers in Bavaria and NRW — the two largest eldercare regions by headcount, and the strongest migrant corridors for those source countries. Distribution plan: Facebook migrant-worker groups in those regions.

**Softest assumption:** the 15–20% non-native share is directional (BMAS reports trend, not a clean number). Willingness to pay at €2/month is asserted, not tested — pricing is live but conversion data is zero so far. Flagging both.

---

## right to win

I've spent the last several months researching the cross-border grey-collar corridor between resource-rich countries (India, Philippines, Brazil, South Africa) and resource-deficient ones (Germany, Netherlands) — advising a cross-border staffing company operating in exactly this space. The recurring pattern across every conversation:

- The **COO of a VC-funded India→Germany healthcare recruiter** told me privately that **language is the single biggest driver of churn** — higher than pay, homesickness, or culture shock. Not "a factor." The factor.
- A **founding member at another VC-funded recruiter in the same corridor** added two things: (1) academic ability doesn't predict language-learning temperament — great nurses with great grades routinely stall at German; (2) ~30% attrition once they land, and a similar drop-off rate in German classes before they even leave India.
- Candidates who pass B1/B2 exams still fail demand-side interviews on nuance — enough that provisional job offers have been revoked. They crammed to pass the exam; the exam isn't the job.

The corroborating literature lines up. The **2025 Albanian-nurses study in AIMS Public Health (n=162)** found 45.7% reported workplace linguistic barriers, with technical-medical language as the top friction (mean 4.8/10). **UKB Bonn's recruitment head (Maria Hesterberg)** called language a "worldwide barrier" in *InfoMigrants* (April 2024). A Filipina nurse at the same hospital, Custodio, described writing down unknown words during every shift and studying them at home — Kaya's practice mode is that exact loop, automated.

**Operator background.** Multiplier (2021–2025) — built cross-border employment, payroll, and compliance infrastructure across **99 countries from Seed to Series B**. Relevant but not identical: I've shipped the rails migrant workers travel on, not the shift-floor tool they use once they arrive.

**Honest gap.** I'm not a caregiver, I don't have clinical training, and I haven't run an India→EU physical-worker deployment corridor myself. The strongest direct signal is waitlist self-selection (15 signups on landing-page-only traffic) and the candidate-side conversations above. Founder to run 3+ user interviews before any claim above L3.

---

## why now

Two real unlocks, both recent.

1. **Sub-second medical translation, cheap enough to freemium.** Gemini 2.5 Flash-Lite + Groq Whisper-large-v3-turbo deliver DE↔EN with eldercare glossary context at <1s end-to-end. 18 months ago this was slow, expensive, or low-quality — pick two. Layering a 93-term (scaling to ~1000) glossary into the system prompt and still returning in a second is a 2026 capability.
2. **Germany's care-worker crisis is an active policy tailwind — and the language bar just got higher.** The federal government runs international recruitment programs (India, Philippines, Mexico, Brazil) to fill a domestic shortfall; the **Bundesagentur für Arbeit** reports foreign caregivers at **16% of the workforce (2023)**, up meaningfully over the prior decade. In the same window, the **nursing language requirement was raised from B1 to B2**. UKB Bonn's recruitment head confirmed to *InfoMigrants* (April 2024) that many Filipino nurses enrolling in beginner German courses dropped out after the change. The shortage got sharper, not softer. A specific labor-policy shift, not "AI is hot."

---

## moat

The moat compounds across **three independent vectors**. Each vector strengthens with scale, and they don't substitute for each other — they stack.

- **Vector 1: proprietary data flywheel — already instrumented, not aspirational.** As of 2026-04-26 every translation through Kaya emits a `translation_events` row capturing engine, confidence tier, glossary hit count, duration, and a sha256 hash of input (no content stored — metadata-only by principle, opt-in for content via "help improve Kaya" toggle). Every thumbs-up / thumbs-down / copy / play / share / cascade-failure is captured as a follow-up event linked via `parent_event_id`. Practice mode separately logs `(phrase, learner guess, verdict, score)` per attempt. **What compounds:** every additional user adds labeled fail-data; every thumbs-down marks a phrase the eldercare crowd flags as wrong; every practice attempt builds a per-phrase score distribution generic translators can't see. After 4 weeks of real traffic, this becomes the eldercare phrase-correctness corpus that drives both the back-translation confidence check and the next-version glossary tuning. The infrastructure is live (`translation_events`, `ui_events`, `event_insert_errors`, derived views `user_lifecycle_state` / `voice_meter_warm` / `should_have_paid`, plus the `pipeline_health` heartbeat). Spec in `TELEMETRY.md` §6/§7/§8; verifiable via `select * from public.pipeline_health`.

- **Vector 2: distribution wedge from the staffing corridor.** The advisory relationship with a cross-border India→EU staffing company gives Kaya warm access to a cohort of healthcare candidates **3–12 months before they arrive in Germany** — the exact window where language practice has highest ROI. **What compounds:** generic translators reach these users through app-store search *after* they've already struggled; Kaya catches them at the agency-onboarding stage. Each cohort served deepens the relationship with the staffing partner (more data on which language gaps actually predict in-country churn, more case studies to anchor the next cohort), which deepens the warm-channel access. The relationship is the network effect — small but real and compounding with each cohort.

- **Vector 3: expansion wedge — documentation.** The 2025 Albanian-nurses study named **documentation of nursing care** (writing shift notes) as a top friction point alongside spoken communication. Kaya is speak/listen today; the same glossary + confidence-honesty layer extends to a handover-writing tool next. **What compounds:** every surface added (translate → practice → write → handover summaries) sits on the same eldercare phrase corpus + confidence stack. A generic translator team rebuilding this would have to re-curate the glossary, re-build the confidence labelling, and re-earn the data flywheel from zero on each surface.

- **Taste + domain depth running through all three vectors.** 93 hand-curated medical terms today, each vetted for eldercare (ADLs, vitals, handover, symptoms) — not clinical/surgical. Scaling to ~1000 via MeSpEn (CC-BY 4.0), filtered the same way. Confidence-tier honesty enum (`pending` / `unavailable` / `deferred`) means we never silently render a translation we haven't checked — the discipline is *in the schema*, not just the prompt. A generic team would dump 19k MeSpEn pairs into a prompt; that tanks quality and wouldn't survive the eldercare subset filter.

- **Verifiable evidence (run yourself):** `select * from public.signup_metrics`, `select * from public.pipeline_health`, `select state, count(*) from public.user_lifecycle_state group by state`, `select event_type, count(*) from public.translation_events group by 1`. The pipeline returning green for `translation_events` and `ui_events` is the moat-in-motion.

- **Honest about what's NOT moat yet:** no classical network effects (caregivers don't bring caregivers — yet), no proprietary compute. The corridor relationship and the data flywheel both compound, but neither is winner-take-all today.

---

## current state (evidence for live-product-quality)

- Live at https://kayacare.app.
- Email + password auth via Supabase, routed through Resend custom SMTP. Forgot-password flow auto-jumps to "set new password" when the recovery email link is clicked.
- Whitelist gate enforced via `public.users.whitelisted_at`, with auto-whitelist on signup for anyone whose email was on the original waitlist.
- Voice-first translator: mic → Groq Whisper → Gemini 2.5 Flash-Lite → big bold text + read-aloud (Sarvam TTS primary, ElevenLabs fallback). Cascade falls back to Groq Llama, MyMemory, Helsinki-NLP on failure. Output language picker v2 with English + German featured + searchable rest.
- Dashboard at `/app/`, translator at `/app/translator/`, practice at `/app/practice/` (v2 — 3D flip-card, mic input, /10 scoring, server-persisted Today/Lifetime totals via `public.practice_attempts` + `public.practice_totals`).
- Confidence labels on every translation (*Looks right / Double-check / Not sure / Rough guess*).
- **Paddle live checkout** on `/pricing.html`. Signed webhook at `/api/paddle-webhook` verifies HMAC, resolves customer email via Paddle's `/customers` API, flips `paid_at` on the matching user row. Pricing page shows "You're a founding member" state for signed-in paid users.
- **Welcome email** via Resend on first successful translation (CAS-guarded dedupe, can't double-send).
- **Waitlist blast** fired 2026-04-25 to 15 members — idempotent via `blast_sent_at` column.
- Verifiable SQL views: `public.signup_metrics`, `public.signin_funnel`, `public.paid_users`, `public.unmatched_transactions`, `public.practice_totals`.

---

## the numbers (rubric evidence)

> Founder: run these before submitting and paste the **output** into the submission, not just the count. Judges can verify against the schema in `waitlist/supabase/`.

```sql
-- total signups + first-use events, lifetime and last 4 days
select * from public.signup_metrics;

-- signin drop-off funnel (8 steps, zero-filled)
select * from public.signin_funnel;

-- paid users (founding members)
select * from public.paid_users;

-- unmatched paddle transactions (paid with emails not on platform)
select * from public.unmatched_transactions;

-- waitlist total (still-active subscribers only)
select count(*) as waitlist_total
from public.waitlist
where unsubscribed_at is null;
```

Pasting query output (not just a number) lets a judge verify against `public.users`, `public.signin_events`, and `public.waitlist` schemas. Screenshots of the Supabase SQL editor work too.

---

## what we explicitly haven't built

Honesty up front.

- **No in-person interviews yet.** Waitlist self-selection is the only user signal. L2–L3 on pain.
- **Paddle live checkout shipped** (KYC closed during sprint). Signed webhook writes `paid_at` on match.
- **Online-only.** No offline mode in POC. WASM pipeline deferred.
- **DE ⇄ EN only.** The 30+ languages in the output picker are placeholders; only English and German work.
- **No shareable artifact / virality loop.** Intentional — not a Virality-track submission. Practice totals are visible, not shareable.

---

## how to reach us

- Product: https://kayacare.app
- Email: **hello@kayacare.app** (general), **legal@kayacare.app** (GDPR / data)
- Operator (per `/impressum.html`): Ashish Verma, Germany
- Repo: this submission sits at the root of the Kaya repo; `PROJECT.md`, `POC-USER-STORIES.md`, and `PIPELINE.md` are the source-of-truth docs for scope, flows, and engineering decisions respectively.
