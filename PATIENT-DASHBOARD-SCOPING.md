# Kaya — patient-as-homepage scoping

> Scoping doc for elevating patient-session context to the dashboard's primary surface.
> Pairs with: `PROJECT.md` (master), `POC.md` (scope), `DESIGN.md` (system), `CLAUDE.md` (engineering process).
> Status: scoping (not yet built).
> Last updated: 2026-04-26

---

## why this exists

A caregiver doing a morning round visits 6–10 patients. Today, switching from patient A to patient B in Kaya costs **5 taps + a form**:

1. Tap "End session" on the dashboard banner
2. Tap "Start a session →" on the inactive banner
3. Land on `/app/consent/`
4. Fill: patient initials, language, gender (radio), care-context (free text), consent-type radio
5. Tap "Start session" → return to dashboard → tap "Translate"

For a use case where switching is the dominant flow, this is the wrong unit of work. **Patient context should be the dashboard's primary affordance, not a thin banner above the feature cards.**

The user articulated it directly (2026-04-26): *"why is that not a feature on the homepage so that the patient can be also easily changed. think like a customer."* The tool should match how rounds actually work.

---

## current state (what's there)

**Storage** (`waitlist/app/session.js`):
- `kaya.session` — single active session in localStorage
- `kaya.sessions.history` — last 20 ended sessions (added 2026-04-26 with the V2 lift)

**UI surfaces** :
- Dashboard (`/app/`): a thin "session banner" — either "No active patient session · Start a session →" *or* "Session with HC · 14:32 · 3 translations · DE speaker · End". Sits between the greeting and the feature-grid. Plus a "Past sessions" list section below the minutes meter (inactive when empty).
- Consent flow (`/app/consent/`): full form for new sessions. ~5 fields including a 500-char care-context note + consent-type radios + (if proxy) proxy-agreed-by free text.
- Translator (`/app/translator/`): renders the same session banner at top so the caregiver can see context but can't switch from inside the tool.

**What's missing**:
- Quick-switch among recent patients (no UI affordance — every switch goes through full consent form).
- Resume signal — same initials within a shift means "same patient, just continuing." Today every resume is a fresh consent form regardless of recency.
- Patient-card prominence — the session banner is treated as ambient info, not the primary action surface.

---

## decisions to lock before building

These need founder sign-off before code.

1. **Resume window for "same patient, continuous shift" — what counts as continuous?** Proposal: ≤ 2 hours since the last session with matching initials → soft re-confirm (one toggle: *"Still the same patient, same consent"*). >2 hours OR new initials → full consent form. Per-session consent stays a hard requirement, but the metadata (initials, lang, gender) pre-fills.
2. **Patient identifier — initials only, or also a patient-id (UUID)?** Today: `patientInitials` is a free-text field, used as the only id. Two caregivers could have two HC patients today and the system can't tell them apart. **Recommendation: keep initials as the user-facing label, but generate a stable per-patient UUID locally on first start so multiple HC sessions are distinct in history**. Initials remain the only identifying string visible. UUID is invisible, used only for joining history rows.
3. **Care-context note retention — clear on session end, or carry across resumes?** Today: cleared on `endSession` (per the GDPR-conservative posture). For resume-within-shift it would be nice to carry forward. Tradeoff: GDPR principle of "minimum retention" vs. UX of "don't make me re-type the situation." **Recommendation: carry care-context across resumes within the 2-hour window only. Discard outside that window.**
4. **Server-side persistence — yes, no, or later?** This scoping doc proposes localStorage-only for now (matches today's posture). Cross-device sync is a separate decision (V2 — see `POC.md` parking lot). Flag for confirmation.
5. **What if there's already an active session and the user taps "switch to MS"?** Two options: (a) auto-end the active session and start MS, (b) prompt "End session with HC and start with MS?" with a one-tap confirm. **Recommendation: (b)** — explicit beats implicit when consent is involved.

---

## proposed redesign

### Dashboard structure (replace, don't add to)

```
[topbar — brand + sign-out]

[greeting]                                      "Hi, Ashish."

[PATIENT CARD — primary affordance, replaces session banner]
  Active state:
    ┌──────────────────────────────────────────────────┐
    │  HC                          [Switch ↻] [End ◼]  │
    │  Patient · DE speaker · 14:32 · 3 translations   │
    │  "Confused about meds — bedside dropping things" │   ← care-context if present
    └──────────────────────────────────────────────────┘

  Inactive + has history (most recent 3 patients shown as resume tiles):
    ┌──────────────────────────────────────────────────┐
    │  Continue with                                    │
    │  [HC · 12m ago] [MS · 3h ago] [JO · yesterday]   │
    │                                            [+ New patient]
    └──────────────────────────────────────────────────┘

  Inactive + no history (first-ever):
    ┌──────────────────────────────────────────────────┐
    │  + Start a patient session                        │
    │  Verbal consent + minimal patient ID, all local. │
    └──────────────────────────────────────────────────┘

[feature grid: Translate / Practice]

[minutes meter (when relevant)]

[past sessions list  — full history, last 20]
```

### Switch flow (the main shortcut)

User taps a "Continue with HC" tile from the dashboard:

- If most-recent HC session ended ≤ 2h ago: **soft re-confirm modal** (*"Still the same patient HC, still verbal consent?"* → one toggle, one button). On confirm: new session row, same initials/lang/gender, care-context carried, ready in <1s.
- If HC was last seen > 2h ago: navigate to `/app/consent/` with form **pre-filled** (initials, lang, gender from history). Caregiver verifies, taps Start. Form retains the consent-type discipline.
- If there's an active session with someone else: prompt *"End session with [current] and start with HC?"* — one tap to confirm.

### Translator-side awareness (scope creep risk — flag)

Should the translator know which patient is active and tag every translation with that patient's local UUID? **Out of scope of this doc** — that's the V2 "patient memory across sessions" item from the POC parking lot. Note as a follow-on.

---

## telemetry implications (per CLAUDE.md "telemetry per feature" rule)

New events to add (need rows in `TELEMETRY.md` §7 + registration in `pipeline_health` view):

| event_name | when fired | payload | retention | report metric |
|---|---|---|---|---|
| `session_started` | startSession() success | `{ resumed: bool, source: "fresh" | "soft_resume" | "consent_form" }` | metadata-only | activation funnel + workflow signal |
| `session_ended` | endSession() | `{ duration_ms, translation_count }` | metadata-only | "what flipped" feed for fade count |
| `patient_switch` | user taps a "Continue with X" tile while another session is active | `{ }` | metadata-only | rounds-fit signal — if non-zero, this validates the entire redesign |

These are `ui_event_type` extensions (not new tables). Migration: add to the enum.

---

## build slices (parallel agents per `CLAUDE.md` engineering process)

Three independent slices.

**Slice A — `kaya.patient.uuid` per-patient stable id + history schema upgrade.**
- Files: `waitlist/app/session.js`
- Changes: add `patientUuid` (generated on first start with given initials) to session shape; rewrite history reads to group by uuid; back-compat with existing localStorage rows that don't have uuid (treat absence as "single legacy patient").
- Acceptance: starting a session twice with same initials creates two distinct history rows with different uuids; querying `getSessionHistoryByPatient(uuid)` returns only matching rows.

**Slice B — patient card + resume-tile UI on dashboard.**
- Files: `waitlist/app/index.html` (dashboard), `waitlist/app/session.js` (helper exports)
- Replaces: the existing `<div id="sessionBanner">` mount with a richer patient-card component. Adds resume tiles. Rewires the past-sessions list to live inside the patient card OR fold below it.
- Acceptance: switching from active-state to inactive-state to has-history-state renders correctly without page reload; resume tile click triggers the right flow (soft re-confirm vs. consent-form-with-prefill).

**Slice C — soft-resume consent flow + ui_events instrumentation.**
- Files: `waitlist/app/consent/index.html`, new `waitlist/api/_lib/session-resume.js` helper if needed
- Adds: pre-fill query-params support (consent flow accepts `?initials=HC&lang=de&gender=female&resume=true` and pre-populates), soft-resume modal on dashboard for ≤2h cases, telemetry emission.
- Acceptance: tapping resume-tile within 2h shows the modal not the form; outside 2h shows the form with values pre-filled; telemetry rows land in `ui_events`.

---

## POC step (per the engineering-process two-part scoping rule)

Before scaling up, build a small POC to verify the resume-window assumption against real usage:

1. Ship **Slice A only** (uuid + history-by-patient).
2. Add a temporary 2-tile resume area below the existing session banner — no consent flow change, no patient-card refactor. Just: *"Continue HC"* / *"Continue MS"* buttons that call existing `startSession()` with prior values.
3. Watch behavior for 1 week (or 50 sessions, whichever comes first):
   - How often do caregivers tap a resume tile vs. start fresh?
   - Within what window? Are 2 hours, 4 hours, 24 hours all common, or does usage cluster tightly?
4. Take learnings → finalize the resume window + consent rules → build Slice B + C properly.

If POC shows resume tiles are tapped <10% of session starts, the entire redesign needs rethinking — caregivers may be doing one-patient-at-a-time despite the rounds assumption. Don't scale up before that data exists.

---

## scope explicitly out

- Cross-device patient memory (server-side `public.patient_sessions` table). Separate decision.
- Translation history tied to patient UUID. V2 parking-lot item.
- Patient timeline view ("everything HC said + everything I translated last week"). V2.
- Auto-detect "is this the same patient as before" via voice/biometric. Definitely never.

---

## next steps

1. Founder reviews + signs off on the 5 locked decisions in section "decisions to lock".
2. Build POC (Slice A + temporary 2-tile resume) — ~half-day.
3. Watch for 1 week; capture learnings.
4. If validated, scale to full Slice B + C.
5. Telemetry rows land in `TELEMETRY.md`; archive this scoping doc.

---

## related context

- Today's session-history shipment (V2 lift, `kaya.sessions.history` localStorage cap-20) is the foundation Slice A builds on.
- `POC.md` parking-lot lists "Patient memory across sessions" and "Patient workspace UI" as V2 items — this scoping doc lifts the *workspace UI* piece into POC, defers the *memory* piece to V2 proper.
- `DESIGN.md` will need a "patient card" component pattern entry once Slice B ships.
- "Solve structurally" + "Long-term product experience trumps short-term wins" both apply — this redesign is a structural fix to a workflow misfit, not a cosmetic patch.
