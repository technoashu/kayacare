# Kaya — patient-as-homepage scoping (v2 — simplified)

> Scoping doc for elevating patient-session context to the dashboard's primary surface.
> Pairs with: `PROJECT.md` (master), `POC.md` (scope), `DESIGN.md` (system), `CLAUDE.md` (engineering process).
> Status: scoping (not yet built).
> Last updated: 2026-04-26 — **simplified after founder pushback on over-engineering** (UUID + 2h window dropped).

---

## why this exists

A caregiver doing morning rounds visits 6–10 patients. Today, switching from patient A to patient B in Kaya costs **5 taps + a form**:

1. Tap "End session" on the dashboard banner
2. Tap "Start a session →"
3. Land on `/app/consent/`
4. Fill: initials, language, gender, care-context note, consent-type radio
5. Tap "Start session" → return to dashboard → tap "Translate"

For a use case where **patient-switching is the dominant flow**, this is the wrong unit of work. Patient context should be the dashboard's primary affordance, not a thin banner above the feature cards.

User's words (2026-04-26): *"why is that not a feature on the homepage so that the patient can be also easily changed. think like a customer."*

---

## design principles for this redesign

Locked from prior conversations and central memory:

1. **Solve structurally, not symptomatically.** A workflow misfit (5-tap switch where 1 should suffice) is the structural problem; cosmetic patches don't help.
2. **Long-term product experience trumps short-term wins.** No metric-shaped polish that hurts how the product feels.
3. **Simple solutions to real problems beat complex ones long-run.** Default to the smallest version that solves the actual problem. Drop UUIDs, time-windows, soft-resume modals, and other "rigour" that doesn't earn its keep at POC scale.

---

## current state

**Storage** (`waitlist/app/session.js`):
- `kaya.session` — single active session in localStorage
- `kaya.sessions.history` — last 20 ended sessions (added 2026-04-26)

**UI surfaces**:
- Dashboard (`/app/`): a thin "session banner" above the feature-grid. Either *"No active patient session · Start a session →"* or *"Session with HC · 14:32 · 3 translations · DE speaker · End"*. Plus a "Past sessions" list section below the minutes meter.
- Consent flow (`/app/consent/`): full form for new sessions — ~5 fields including a 500-char care-context note + consent-type radios + (if proxy) proxy-agreed-by free text.
- Translator (`/app/translator/`): renders the same session banner at top — visible context, no switch affordance from inside the tool.

**What's missing**:
- Quick-switch among recent patients. Every switch goes through full consent form.
- Pre-fill on resume — same patient initials + lang + gender from history don't pre-populate the form.

---

## the simple design

**Patient identifier:** the initials the caregiver typed. No UUID, no hidden id. If they have two HCs, they disambiguate by recency or context — same as on paper. POC-scale collisions are rare and the caregiver knows which is which.

**Metadata retention:** the existing `kaya.sessions.history` already stores last-20 ended sessions perpetually until the caregiver hits "Clear history." No time-window, no expiry. Their device, their data.

**Consent:** per-session, **always fresh**. GDPR Art 9 requires it. Resume tiles pre-fill metadata (initials, lang, gender, care-context) but the consent form *still appears*, the caregiver still re-asks the patient verbally, still flips the toggle. No soft-resume shortcuts.

**Switch flow:**

```
Dashboard
  ↓
[Past sessions list] — most recent 3 patients shown as resume tiles + "+ New patient"
  ↓
Tap "HC" → open /app/consent/?initials=HC&lang=de&gender=female&care_context=...
  ↓
Form pre-filled. Caregiver verifies, asks for verbal consent, flips toggle, taps Start.
```

**That's it.** From 5 taps + form-typing to **3 taps + verify**.

---

## decisions LOCKED (founder, 2026-04-26)

Both decisions resolved toward maximum simplicity for the POC. Revisit later based on observed behavior.

1. **Active-session conflict on tile-tap → just close.** Auto-end the active session and start the new one. No confirm modal at POC. Caregiver clicked the new tile, that IS the intent. Founder: *"in POC just close — later we can relook based on behavior. want to keep the flow super simple in poc stage."*

2. **Resume-tile content → just the initials.** No relative time, no translation count, no language pill. Founder: *"just the name. keep it simple."*

**The default-is-simple rule for this redesign:** complexity is added *only* in response to observed problems, never pre-emptively. Founder (2026-04-26): *"we can check if users find difficulty in resuming or if there is any conflicting data then that should be a use case to add any layer of complexity. default is simple."* Concrete triggers that earn complexity later: (a) caregivers report difficulty resuming the right patient, (b) two same-initials patients cause real-world data conflicts, (c) telemetry shows a >X% mistake rate on the resume flow. Without one of those signals, the design stays as-shipped.

(Server-side persistence stays out of scope. localStorage-only matches today's posture and the privacy story. V2 if data shows cross-device sync is needed.)

---

## telemetry (per CLAUDE.md "telemetry per feature" rule)

Two new `ui_event_type` enum values added to existing `ui_events` table — no new tables, no new endpoint.

| event_name | when fired | payload | report metric |
|---|---|---|---|
| `session_started` | startSession() success | `{ resumed: bool }` | rounds-fit signal — % of session starts that came from a resume tile vs. a fresh start. Single metric the POC validates. |
| `patient_switch` | user taps a resume tile while an active session is non-null | `{}` | confirms the *switching* assumption (separate from *starting*) |

These flow through `pipeline_health` automatically once they're in the enum. New event sources documented in `TELEMETRY.md` §7.

---

## build (one slice, parallel-agent-ready)

**Slice — patient resume tiles + consent pre-fill.**

Files:
- `waitlist/app/index.html` — dashboard: replace the existing "Past sessions" list rendering with a tighter "patient picker" component. Active-state shows current session; inactive-state shows resume tiles for most-recent-3 patients + "+ New patient" tile.
- `waitlist/app/consent/index.html` — accept query params (`?initials=...&lang=...&gender=...&care_context=...`) and pre-populate the form fields when present. Consent toggle is **never pre-checked**.
- `waitlist/supabase/2026-04-NN-add-resume-event-types.sql` — alter `ui_event_type` enum: add `session_started`, `patient_switch`.
- `waitlist/app/index.html` (script) — emit the two new events.
- `TELEMETRY.md` §7 — document the new event types.

Acceptance:
- Inactive session + has history → dashboard shows up to 3 resume tiles + "+ New patient".
- Active session → dashboard shows current session card with End button (resume tiles hidden).
- Tap resume tile → consent form opens with metadata pre-filled, consent toggle empty.
- Tap "+ New patient" with active session → confirm modal *"End session with [current] and start fresh?"* with one-tap confirm; if no active session, navigates straight to consent form (empty).
- Telemetry: `session_started` fires on consent submit with `resumed: true` if pre-fill was used, `resumed: false` for fresh starts. `patient_switch` fires when a resume tile was tapped while a session was active.

Estimated scope: **~2 hours** (including test).

---

## POC step (single-signal validation)

Before scaling further, validate the core assumption: **caregivers actually use the resume flow.**

1. Ship the slice above to production.
2. Watch for **1 week or 50 session starts**, whichever comes first.
3. Single metric: `% of session_started events with resumed=true`.

Gates:
- **≥30% resumed** → assumption holds, redesign was the right call. Polish (animations, sub-tiles, etc.) becomes worthwhile.
- **<30% resumed** → caregivers do one-patient-per-session despite the rounds intuition. The switching frame is wrong; rethink.

No 2-week iteration loop, no multi-stage rollout, no thresholds-on-thresholds. One ratio, one decision.

---

## scope explicitly out

- **Patient UUIDs / hidden identifiers.** Initials are the join key.
- **Time-windowed resume rules.** Always show consent fresh; metadata persists until caregiver clears.
- **Cross-device patient memory** (server-side `public.patient_sessions` table). V2 if real cross-device demand surfaces.
- **Translation history tied to patient.** V2 — separate decision from this redesign.
- **Patient timeline view** ("everything HC said + translated last week"). V2.

---

## what changed from the v1 (over-engineered) draft

For the record, since the simplification was a real learning moment:

| v1 (over-engineered) | v2 (simple) | why |
|---|---|---|
| stable per-patient UUID | initials text as join key | UUID solves a hypothetical collision problem, makes data more identifying not less. Initials are sufficient at POC scale. |
| 2-hour soft-resume window | always-fresh consent + perpetual metadata | conflated metadata-retention with consent-timing. GDPR requires per-session consent; metadata has no time constraint. The 2h threshold solved nothing. |
| 3 build slices (A/B/C) | 1 slice | UUID slice removed; soft-resume modal removed; everything that's left is small enough to ship together. |
| POC = "watch for window-of-recency patterns" | POC = "ratio of resumed:fresh starts" | the question I was testing was born from defending the 2h threshold. drop the threshold, drop the question, keep the actual signal. |

Captured to learnings: when a design feels "rigorous" because of identifiers, time-windows, or middle-ground abstractions, ask if the problem is real or imagined.

---

## next steps

1. Founder reviews + signs off on the 2 real decisions (active-session conflict, resume-tile content).
2. Build the slice (~2h).
3. Ship to prod, watch the resumed-ratio for 1 week / 50 starts.
4. If ≥30%, polish; if <30%, rethink.
5. Telemetry rows land in `TELEMETRY.md`; archive this scoping doc once shipped.
