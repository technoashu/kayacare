# Kaya — research: persona, pain, competitive, SOM

> Who we're building for, what we know vs what we're still guessing, and the honest shape of the opportunity.
> Last updated: 2026-04-25

---

## persona

**Primary:** a migrant caregiver working in a German eldercare home or visiting patients at home. Non-native German (functional but patchy — shaky on medical terms, dialects, elderly speech). Mobile-web user on their phone, often one-handed. Primary language is frequently Hindi, Tamil, Malayalam, Tagalog, Cebuano, Arabic, or Spanish. English is a working second language.

**Out of POC (V2+):** doctor, employer/nursing community, patient themselves.

### the workforce

Germany's care workforce (*Pflegekräfte*) is roughly **1.6M** (BMAS, 2023). The sector is under structural shortage — an aging population, limited domestic supply — and the federal government actively recruits internationally to close the gap. Formal programs source from India, the Philippines, Indonesia, Morocco, Tunisia, Latin America, Hungary, Poland, and Brazil. Migrant-caregiver share is trending up year-on-year (~7–10% growth in foreign-born hires, per BMAS reporting). Most arrive with A1–B2 German from a pre-departure course that doesn't cover clinical vocabulary (*Dekubitus*, *Harndrang*), regional dialects (Bavarian, Swabian, Saxon, Plattdeutsch), or elderly speech patterns (slurring, low volume, mumbling, cognitive decline). They land in eldercare homes in Bavaria and NRW — the two largest regions by eldercare headcount — and hit medical German from day one.

---

## pain evidence

**Honest state: no in-person interviews yet.** The only signal we have is the waitlist — people who self-selected into the target persona by signing up at `/` after reading the landing page. That is *weaker* signal than an interview; it shows intent but not magnitude.

Per the GrowthX rubric this caps pain-severity at **L2–L3** without quotes. Founder to run 3+ interviews before any claim above that.

### what we believe, marked as beliefs

- **Frequency:** every shift. A caregiver doing a morning round with 6–10 elderly patients hits medical terms, dialect, and elderly speech patterns continuously. Handover alone is a 15-minute stream of clinical German. *(Inference from workflow, not from interviews.)*
- **Severity:** real. A mistranslated medication instruction, a misheard symptom (*Atemnot* vs *Atemrot*), or a missed *Schmerzen bei Wasserlassen* is a clinical miss with clinical consequences. The dignity cost is equally real — elderly patients get frustrated, caregivers get embarrassed, trust decays. *(Inferred from the clinical consequence of mistranslation, not yet validated against a caregiver saying "this happened to me.")*
- **What they do today:**
  - **Google Translate** — no medical context; mistranslates things like *Fieber* → *fire* when audio is shaky.
  - **DeepL** — better general quality, but no dialect handling, no elderly-speech robustness.
  - **Ask a colleague** — slow, interrupts them, embarrassing.
  - **Guess** — worst option, still common.

### quotes

*None yet.* Scaffolded here so we have a place to paste them after the first interviews:

> _"[caregiver quote about a specific translation miss — scenario, consequence, feeling]"_ — [name, role, country of origin, region]

> _"[caregiver quote about what they do when Google Translate fails]"_ — [...]

> _"[caregiver quote about practice mode or handover prep]"_ — [...]

---

## competitive analysis

| tool | what it does | why it's not us |
|---|---|---|
| **Google Translate** | generic machine translation across 100+ languages | no medical context, no dialect handling, no caregiver workflow, no confidence signal beyond "we translated it." *Fieber → fire* is a real failure mode. |
| **DeepL** | higher-quality generic translation, especially DE ⇄ EN | no medical glossary, no dialect robustness, no eldercare framing. Better baseline than Google; same workflow gap. |
| **Wispr Flow** | voice dictation into any text field | orthogonal product — dictation, not translation. A caregiver could dictate in their own language but still has to translate separately. |
| **ChatGPT / generic LLM apps** | can translate on demand if prompted well | one-off prompts don't ship as a caregiver workflow. No practice mode. No patient-consent flow. No privacy stance specific to clinical data. No meter / free tier / payment path shaped for low-ACV workers. |

**What's defensible against each:** a medical glossary (93 entries today, scaling to ~1000 via MeSpEn), eldercare-specific prompt tuning (dialect reconstruction, elderly speech), a practice mode that builds a labelled eldercare-vocabulary dataset over time, and a workflow (session + consent + history) that embeds in the shift — not a chat window the caregiver opens every time.

---

## som (bottom-up math)

Germany's care workforce (*Pflegekräfte*) is ~1.6M (BMAS, 2023). Non-native German speakers are a growing share — the government actively recruits internationally. Credible range for non-native share is **15–20%** in 2026, trending up.

- Serviceable target users (Germany, 2026): **~300,000** non-native caregivers
- ACV: €2/month → **€24/year** (founding plan €29/year also exists)
- **SOM = 300,000 × €24 = €7.2M/year ≈ ₹65 crore/year**

Per the Revenue rubric this lands at **L4** (₹10 cr to ₹1,000 cr, math shown).

**Beachhead:** Indian + Filipino caregivers in Bavaria and NRW — the two largest eldercare regions by headcount, and the strongest migrant corridors for those source countries. Distribution plan: Facebook migrant-worker groups in those regions.

**Softest assumption — flagged:** the 15–20% non-native share is *directional*. BMAS reports the trend (international recruitment programs, year-on-year foreign-hire growth) but doesn't publish a clean quarterly number for non-native share of the working *Pflegekräfte* headcount. Willingness to pay at €2/month is asserted, not tested — pricing is live but conversion data is zero so far.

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

## open research questions

Things we don't yet know — each one would change product or pricing decisions:

- **True non-native share in *Pflegekräfte*.** The 15–20% figure is an assumption, not a measured number. A tighter figure (or a regional breakdown for Bavaria / NRW) would sharpen SOM and beachhead targeting.
- **Willingness to pay at €2/month vs €29 founding.** Pricing is live; conversion data is zero. Need ≥ 100 signups through to checkout before we can read anything.
- **Retention shape for a translation-plus-practice product.** Do caregivers churn after the first week of novelty, or does practice mode create a habit? No data yet — requires the POC to have been live for ≥ 30 days.
- **Expansion appetite beyond DE ⇄ EN.** Does a user of the DE ⇄ EN translator actually want Hindi/Tamil/Tagalog output, or is that speculative? The 30+ language picker currently lists options as "coming soon" — which ones actually get tapped on is signal we're not yet instrumenting.
- **Employer / nursing-community willingness to partner.** `partner@kayacare.app` is listed but no inbound yet. Separate research track.
