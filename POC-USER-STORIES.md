# Kaya POC — user stories

> Reference doc for the POC user experience. Updated on each milestone.
> Paired with `PROJECT.md` (scope + checklist) and `PIPELINE.md` (engineering).
> Last updated: 2026-04-24

---

## persona

**Primary:** a migrant caregiver working in a German eldercare home or visiting patients at home. Non-native German (functional but patchy — shaky on medical terms, dialects, elderly speech). Mobile-web user on their phone, often one-handed. Primary language is frequently Hindi, Tamil, Malayalam, Tagalog, Cebuano, Arabic, or Spanish. English is a working second language.

**Out of POC (V2+):** doctor, employer/nursing community, patient themselves.

---

## flow overview

```
Landing
  └─ "Try translator"
       └─ /app/                          (auth gate 1: signed in?)
            ├─ not signed in → /app/signin/  (email + 6-digit OTP)
            └─ signed in → (auth gate 2: onboarded?)
                 ├─ not onboarded → /app/onboarding/
                 └─ onboarded → /app/     (translator, always works)
                     ├─ (optional) Start patient session → /app/consent/ → /app/ with patient
                     └─ (optional) Practice → /app/practice/
```

**Key principle:** after onboarding, **translation and practice are both immediately usable**. A patient session is an opt-in feature, not a gate.

---

## user stories

### US-1 — sign in
As a caregiver, I want to sign in with my email and a 6-digit code, so I don't manage a password on my phone.

**Acceptance**
- Email-only field, one-tap send.
- 6-digit code arrives in < 90s (Supabase default mail; spam-bucket risk).
- Session persists ~1 week without re-auth.

**Status:** ✅ built (needs Supabase OTP length set to 6 + email template customized — in progress 2026-04-24).

---

### US-2 — onboard once
As a new caregiver, I want to give Kaya a minimal profile and agree to voice-processing terms, so I know what the app does and it knows enough to help me.

**Fields (one screen)**
1. **"What should we call you?"** — text, *required*, max 32 chars. Greeting + personalization.
2. **Primary language** — dropdown, *required*. English is the default and the only one currently functional for output. Other options capture intent; they activate as we roll out multi-lang output. Hint under the field: *"Currently Kaya replies in English. Your selected language will activate as we expand."*
3. **How much German do you understand?** — radio, *optional*. Functional labels, not CEFR.
   - *"I can follow simple, clear conversations"*
   - *"Day-to-day is fine, medical words trip me up"*
   - *"Medical terms are mostly OK, dialects and accents are hard"*
   - *"I'm confident, I just want a safety check"*
   - *"Prefer not to say"*
4. **App consent tick** — *required*.
   Text: *"I understand Kaya processes my voice to translate. I will not record any patient without their explicit consent."*

**On submit:** writes to `public.users`, sets `onboarded_at = now()`, redirects to `/app/`.

**Status:** ⬜ to build (next step).

---

### US-3 — translate with zero cognitive load
As a signed-in caregiver, I want to open the translator and translate voice or text immediately — with nothing to fiddle with and a clean, copyable, human-sounding output.

**Input side (radically simplified)**
- One textarea + one mic button. **No input language picker** — the cascade auto-detects DE vs EN.

**Output side**
- Big bold text output.
- **Simple confidence label + icon**, not jargon:
  - ✓ *Looks right*
  - ? *Double-check*
  - ! *Not sure*
  - ✗ *Rough guess*
- **Copy** button (clipboard).
- **Hear it** button — ElevenLabs natural voice (Web Speech API fallback only if network fails or key missing).
- **Output-language picker** at the top — English default, hint under: *"Currently English only. More languages coming."*
- **Scroll-back list** of the last 5 translations in the session — each one still has Copy + Hear it so caregivers can reference earlier turns.

**Acceptance**
- `/app/` renders in < 1.2s on 4G; no redirect to patient consent; patient session is an optional CTA.

**Status:** 🟡 core flow works; input picker / copy / confidence labels / ElevenLabs / scroll-back under build 2026-04-25.

**Status:** 🟡 built but currently gates on patient session. Needs to be loosened (change planned).

---

### US-4 — practice anytime
As a caregiver, I want to drill medical German sentences — listen, type or say what I understood, get a score — without needing to start a patient session.

**Acceptance**
- `/app/practice/` accessible from `/app/` nav at any time.
- Sentences, not single words (42 curated across Handover / Symptoms / Medication / Mobility / Emergency).
- Per-card score 0–100 with feedback on what was got vs missed.
- Cumulative score at the end of a practice session.
- **No patient session required.**

**Status:** ✅ built (decoupled from patient session 2026-04-24).

---

### US-5 — start an optional patient session
As a caregiver about to start a shift with a specific patient, I want to capture minimal patient context + consent once per patient, so my translations for this shift are tied to that patient.

**Fields (when user clicks "Start patient session" from translator)**
1. **Patient nickname** — text, *required*, max 12 chars (e.g. "Frau M."). Not a full name.
2. **Patient's spoken language** — radio, DE default, EN alternative.
3. **Patient gender** — radio, *optional* (Female / Male / Non-binary / Prefer not to say).
4. **Anything to remember about their care** — free text, *optional*, up to 500 chars. Collapses diagnosis + care-needs into one flexible field.
5. **Consent capture** — *required*, one of:
   - *"The patient agreed verbally"* (caregiver reads the consent script to patient)
   - *"A family member or legal guardian agreed (proxy)"* — for non-verbal patients
6. **(Future, POC-deferred):** 10-sec verbal consent audio clip, stored locally only.

**On submit:** writes to localStorage (device-only per scope's "not stored server-side"), redirects to `/app/` with session banner showing active patient.

**Status:** ✅ nickname + language + gender + care-context + verbal-OR-proxy consent all shipped 2026-04-25. **Removed:** caregiver-name field (redundant with onboarding's `display_name`). **Deferred:** 10-sec verbal-consent audio clip (V2).

---

### US-7 — free-tier transparency + upgrade nudge
As a caregiver trying Kaya, I want to see how much of the free tier I've used and a clear path to upgrade before I run out.

**Acceptance**
- Top of `/app/`: *"N of 30 free voice minutes this month"* with a progress bar.
- Only voice translations count toward the meter. Text translations + practice mode are unmetered.
- At >=75% used → progress bar turns warn (amber).
- At ≥100% → progress bar turns coral + **Upgrade** CTA appears linking to `/pricing.html`.
- Paddle is in sandbox mode today; CTA still shows, with the existing "test mode" banner on pricing.html. Real entitlement-gating waits for Paddle KYC.

**Status:** ✅ shipped 2026-04-25 (migration + server tracking + UI meter + CTA).

---

### US-8 — performance budget
Internal acceptance, not a user-facing story.

- `/app/` first render < 1.2s on 4G.
- Onboarded check cached in localStorage keyed by user-id — skips a Supabase round-trip on every subsequent page load.

**Status:** ✅ shipped 2026-04-25.

---

### US-6 — end a patient session cleanly
As a caregiver finishing a shift, I want to end the patient session and see a short summary.

**Acceptance**
- "End session" button on translator banner.
- Confirms: *"Session ended. X translations in Y minutes."*
- localStorage cleared; translator still usable without patient context afterward.

**Status:** ✅ built (via `session.js` `endSession()`).

---

## primary language picker — proposed list

Flattened into a single `<select>` with optgroups:

- **English** (default, only currently functional output)
- **South Asian** — Hindi, Tamil, Telugu, Malayalam, Kannada, Marathi, Bengali, Urdu, Gujarati, Punjabi, Assamese, Manipuri, Nepali
- **Southeast Asian** — Tagalog, Cebuano, Ilocano, Vietnamese, Indonesian (Bahasa), Thai
- **MENA** — Arabic, Farsi, Turkish
- **Africa** — Swahili
- **Eastern Europe** — Polish, Hungarian, Romanian, Ukrainian, Russian, Bulgarian
- **Western Europe + Latin America** — Spanish, Portuguese, Brazilian Portuguese, Italian, French, German
- **Other** (free text follow-up field)

---

## what's explicitly NOT in POC

Parked in `PROJECT.md` V2 parking lot. Named here for clarity:

- Patient memory across sessions (translation history tied to patient)
- Patient workspace UI (filters, summaries)
- Shift / allocator sync
- Social feed / peer learning
- Native iOS/Android apps
- Offline mode (WASM pipeline)
- SSO (Facebook, Instagram, LinkedIn)
- Multi-language translator output beyond DE ⇄ EN

---

## how this doc gets updated

Every time a user story's status changes (⬜ → 🟡 → ✅), update the Status line. If the acceptance criteria change, update them *first*, then build. If new user stories emerge, add them as US-N with the same structure.
