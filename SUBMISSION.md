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
- ACV: €2/month → **€24/year** (founding plan €29/year also exists)
- **SOM = 300,000 × €24 = €7.2M/year ≈ ₹65 crore/year**

Per the Revenue rubric this lands at **L4** (₹10 cr to ₹1,000 cr, math shown).

**Beachhead:** Indian + Filipino caregivers in Bavaria and NRW — the two largest eldercare regions by headcount, and the strongest migrant corridors for those source countries. Distribution plan: Facebook migrant-worker groups in those regions.

**Softest assumption:** the 15–20% non-native share is directional (BMAS reports trend, not a clean number). Willingness to pay at €2/month is asserted, not tested — pricing is live but conversion data is zero so far. Flagging both.

---

## right to win

> *This section needs the founder's direct input. Fill in: domain exposure, unfair advantage, founder-market fit. What's below is scaffolding, not a claim.*

- [ ] founder's relationship to eldercare, German migration, or the caregiver persona (any direct exposure, family, prior work?)
- [ ] founder's operator background (product/engineering shipped at scale? where?)
- [ ] distinctive advantage vs a generic AI team attempting the same problem (language access, partner relationships, distribution into migrant-caregiver communities, clinical review network?)

---

## why now

Two real unlocks, both recent.

1. **Sub-second medical translation, cheap enough to freemium.** Gemini 2.5 Flash-Lite + Groq Whisper-large-v3-turbo deliver DE↔EN with eldercare glossary context at <1s end-to-end. 18 months ago this was slow, expensive, or low-quality — pick two. Layering a 93-term (scaling to ~1000) glossary into the system prompt and still returning in a second is a 2026 capability.
2. **Germany's care-worker crisis is an active policy tailwind.** The federal government runs international recruitment programs (India, Philippines, Mexico, Brazil) to fill a domestic shortfall. Migrant-caregiver share grows ~7–10%/year. A specific labor-policy shift, not "AI is hot."

---

## moat

- **Data flywheel.** Practice mode logs `(phrase, learner guess, verdict, score)` per attempt (`public.practice_attempts`). Over months this becomes a labelled eldercare-vocabulary dataset generic translators don't have.
- **Taste + domain depth.** 93 hand-curated medical terms today, each vetted for eldercare (ADLs, vitals, handover, symptoms), not clinical/surgical. Scaling to ~1000 via MeSpEn (CC-BY 4.0), filtered the same way. A generic team would dump 19k pairs; that tanks quality.
- **Workflow lock-in.** Patient-session flow (consent, session tracking, V2 shift summaries) embeds Kaya into the shift routine. Switching cost grows as history, practice totals, and phrase corrections accumulate.
- **Not moat yet:** no network effects, no proprietary compute. Honest.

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
