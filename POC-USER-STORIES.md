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

### US-1 — sign in — email + password, standard pattern
OTP-only proved clunky in testing (Supabase default sender looked like bot-spam, copying the 6-digit code was fiddly on mobile email clients). Shifting to standard email + password with OTP kept only as the password-reset fallback.

**Primary path: email + password**
- Signup: email + password (min 8 chars, no forced complexity rules for POC). Submit creates `auth.users` with email-confirmation pending; 6-digit OTP emailed; user verifies; account is active.
- Signin: email + password. One screen, two fields. Session persists ~1 week.
- Forgot password: enter email → receive OTP → enter OTP + new password → signed in.

**Email deliverability + branding**
- **Supabase Auth routes through Resend via custom SMTP** (not Supabase's default mailer). Sender: `Kaya <hello@kayacare.app>`. Better inbox placement, recognizable brand.
- **OTP email template (password-reset + email-verification only now) is minimal-styling.** The 6-digit code is the first readable line, huge monospace, zero images or fancy CSS that could render as a non-copyable block.

**Whitelist gate** — only whitelisted users can actually sign in. See US-11.

**Telemetry** — every step emits an event so drop-off is visible. See US-12.

**Status:** 🟡 OTP-only shipped 2026-04-24; email+password + Resend SMTP + new template + whitelist gate under build.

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

**Skip-for-now path**
- A secondary **"Skip for now"** button below the main submit, enabled as soon as the consent tick is checked. Consent is non-skippable because it's the voice-processing permission, not a preference.
- Skip sends an empty `display_name` and `primary_language` to `/api/user-profile` — server treats both as optional; only `app_consent` is strictly required.
- Dashboard handles null `display_name` by falling back to *"Hi there."* for the greeting. Missing language doesn't block translation (cascade auto-detects input; output defaults to English).
- User can complete their profile later from settings (future — no UI for that yet).

**On submit:** writes to `public.users`, sets `onboarded_at = now()`, redirects to `/app/`.

**Status:** 🟡 shipped 2026-04-25; skip-for-now added 2026-04-25 after founder feedback that onboarding was blocking post-reset users.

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
- **Output-language picker** at the top — **English and German are featured pills, side by side** (both fully functional via the cascade). A search input below filters the rest of the 30+ languages, all marked "Coming soon" for now. Selecting a "Coming soon" language shows the hint *"Kaya currently replies in English or German. Your selected language will activate as we expand."*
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

### US-9 — post-login dashboard — pick what you're doing today
As a signed-in, onboarded caregiver, I want to land on a clean dashboard and pick between *translate* and *practice* as distinct features — not be dumped into one of them. Patient-session stays optional, low-key.

**URL restructure**
- `/app/` — **dashboard** (new)
- `/app/translator/` — current `/app/` content moves here
- `/app/practice/` — unchanged
- `/app/consent/` — unchanged (reached only via dashboard's patient-session CTA)
- All inbound links (`/pricing.html`, `/thanks.html`, landing page footer, signin/onboarding redirect targets) update from `/app/` to `/app/translator/` where they specifically meant the translator, and to `/app/` where they meant "open the app."

**Dashboard contents**
1. Greeting: *"Hi, [display_name]."*
2. Two primary feature cards, equal weight, clickable tiles:
   - **Translate** — subtitle *"Real-time German ⇄ English with medical context."* → `/app/translator/`
   - **Practice** — subtitle *"Drill handover phrases."* Shows today's + lifetime score badge if > 0. → `/app/practice/`
3. Voice-minutes meter (visible, secondary prominence) — unchanged from current implementation.
4. Patient-session card — only if an active session is in localStorage. Otherwise a subtle link at the bottom: *"Start a patient session (optional)"* → `/app/consent/`.

**Status:** ⬜ not started.

---

### US-10 — practice mode v2 — flip-card drills that feel valuable
As a caregiver, I want a practice session that feels satisfying, shows me progress across days, and makes me want to come back. Not a toy.

**Interaction model — flip card**
- Each card shows one German medical sentence. A **Hear it** button plays it (Sarvam TTS).
- User types (or speaks via mic) what they think it means in English.
- Submit → the card **3D-flips** to reveal:
  - Accepted translation
  - Score 0–100 for this card
  - Micro-highlights: *what you got* · *what you missed*
- Tap "Next card" → next phrase slides in.

**Copy — remove novice wording**
Current copy sounds like a children's quiz. New copy:

| surface | old | new |
|---|---|---|
| page intro | "Practice *understanding* German." | "Your practice ground. Sharpen the medical German you'll use on shift." |
| input prompt | "what do you think it means" | "Listen, then tell Kaya what it means" |
| correct | "Got it." | "Solid — you caught the key terms." |
| close | "Close — one detail missed." | "Close — sense is right, one word to refine." |
| partial | "Partial — you got the gist." | "You got the gist — here's the precise phrasing." |
| wrong | "Not quite." | "Different meaning — here's the gist." |

**Cumulative scoring**
- **Per-card** score 0–100 (current, keep)
- **Session average** at end of deck (current, keep)
- **Today's total** — sum of this-card scores within the current calendar day (new — persisted server-side)
- **Lifetime total** — sum of all card scores ever (new)
- Both shown as a small top-of-page strip when the user opens `/app/practice/`: *"Today: 240 · Lifetime: 2,840"*

**Schema**
- New table `public.practice_attempts` — one row per answered card: `auth_user_id, card_id, score, verdict, created_at`
- Derived view `public.practice_totals` — `user_id, today_total, lifetime_total, cards_today, cards_lifetime`

**Explicitly out of scope (per founder direction)**
- NO shareable score card / virality artifact
- NO XP/badges/levels (feels patronizing to medical professionals)
- NO leaderboards

**Status:** ⬜ not started. **POC plan:** build one fully-working flip card in isolation (one phrase, animation + scoring + copy) before scaling to the full deck. Get eyes on the flip feel + copy tone before committing.

---

### US-11 — whitelist gate (hard) — early-access model
As the operator, I want control over who can actually sign in while Kaya is in limited beta. Waitlist stays as the default public path; whitelisted users get in.

**Mechanism**
- New column `public.users.whitelisted_at timestamptz` (default null)
- On successful Supabase Auth signin, the signin page queries `public.users.whitelisted_at` for the signed-in user.
- **Whitelisted** → proceed to onboarded-check → translator dashboard.
- **Not whitelisted** → friendly blocker page: *"You're on the waitlist for Kaya. We'll email you the moment your access is ready."* Button back to `/`.
- Founder whitelists users by running `update public.users set whitelisted_at = now() where email = 'x@y.com';` in Supabase SQL editor. No admin UI yet (POC).

**Landing page changes**
- Hero primary CTA goes back to *"Join the waitlist for early access"* (→ `#waitlist`)
- Hero secondary CTA: *"Already invited? Sign in"* (→ `/app/signin/`)
- Nav CTA becomes *"Join waitlist"* (→ `#waitlist`)
- Footer keeps the *"Try the translator"* link for directly-invited users who landed from a shared link.
- FAQ copy: rewrite "Does Kaya work without internet?" answer to match current reality (online-only for POC).

**Status:** ⬜ not started.

---

### US-12 — signin drop-off telemetry
As operator, I want to know where users fall off in the signup/signin flow so I fix the real bottleneck, not my guess.

**Events (metadata-only, GDPR-safe — no emails stored in event rows)**
- `signup_email_submitted`
- `signup_password_set`
- `signup_email_verified` — OTP confirmed
- `signin_attempted`
- `signin_succeeded`
- `signin_failed` with `failure_reason` (string enum: `invalid_password`, `not_whitelisted`, `email_not_verified`, etc.)
- `forgot_password_requested`
- `forgot_password_completed`

**Schema**
- New table `public.signin_events` — `id, anon_session_id uuid, auth_user_id uuid nullable, event_type text, failure_reason text nullable, user_agent text, created_at timestamptz`
- `anon_session_id` is a client-generated UUID stored in localStorage before auth — lets us stitch pre-auth events (email submitted, password set) to post-auth events (signin succeeded).

**Queries**
- `public.signin_funnel` view — drop-off rates at each step over last-N days. Committed to `waitlist/supabase/queries.sql`.

**Status:** ⬜ not started.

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
