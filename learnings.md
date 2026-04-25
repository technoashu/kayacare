# Kaya — learnings

Process failures, session by session. **Not a changelog.** Not feature notes.
The rule: *what did we do first vs. what should we have done first.*

Cross-project patterns get propagated to central memory (`~/.claude/.../memory/feedback_engineering_process.md`) so they survive session loss.

---

## 2026-04-25 — signup + onboarding + TTS + UX batch

### 1. OTP length mismatch
- **What we did first:** Deployed `/app/signin/` with a 6-digit code input, assuming Supabase default OTP length is 6.
- **What we should have done first:** Read the Supabase project's Authentication settings — or emitted one OTP and inspected the email — to find the actual configured length *before* building the input field.
- **Cost:** A user-caught bug + dashboard fix + redeploy. Trust cost: nonzero.
- **Pattern:** Assumed platform default. Should have verified project-specific config.

### 2. Supabase email template didn't contain the OTP code
- **What we did first:** Called `supabase.auth.signInWithOtp` assuming the default "Magic Link" email surfaced the 6-digit token prominently.
- **What we should have done first:** Triggered one test OTP to a real inbox and read the actual email *before* announcing "live, go sign in."
- **Cost:** User clicked the magic link, landed on a confusing page, context-switched to debug.
- **Pattern:** Same as #1 — assumed platform-default behavior matches intent without verification.

### 3. Sarvam voice `meera` was deprecated
- **What we did first:** Wired `/api/tts` with speaker `"meera"` based on LLM training-data knowledge.
- **What we should have done first:** Hit `https://api.sarvam.ai/text-to-speech` with one test payload to list *current* valid speakers for the user's plan before committing a choice.
- **Cost:** Deploy → user test → debug → rebuild → redeploy. ~30 min of overhead.
- **Pattern:** Used LLM memory as the source of truth for third-party API facts.

### 4. ElevenLabs free tier policy changed
- **What we did first:** Wired ElevenLabs with `21m00Tcm4TlvDq8ikWAM` (Rachel) assuming default voices work on free tier.
- **What we should have done first:** One test call with the user's key to a default voice *before* claiming "once you set the key it works." Would have returned 402 immediately and forced the upgrade decision upfront.
- **Cost:** ~20 min debugging Vercel env when the issue was ElevenLabs policy.
- **Pattern:** Same as #3. Assumed external-API behavior based on training knowledge.

### 5. No visual verification before shipping UX changes
- **What we did first:** Shipped Batch A (confidence labels, copy button) + Batch B (scroll-back) + Batch C (minutes meter) across four deploys, smoke-tested with `curl` (HTTP 200 + byte count only).
- **What we should have done first:** Loaded the deployed URL in a real browser (playwright or manual) after each batch and actually walked through the flow.
- **Cost:** Nothing broke visibly, but that was luck. Rulebook bar is *"a human looking at it without wincing"* — curl can't simulate that.
- **Pattern:** Optimized for velocity by skipping the verification step that catches visual regressions.

### 6. POC step skipped
- **What we did first:** Wrote the scoping doc (`PROJECT.md`, `POC-USER-STORIES.md`), then jumped straight into production build.
- **What we should have done first:** Part 2 of the scoping discipline — a tiny throwaway POC against real data. For this session that would've been a 5-minute Sarvam + ElevenLabs key-validation script. Would have caught #3 and #4 in one pass.
- **Cost:** Compounded #3 + #4.
- **Pattern:** Skipped POC because "the plan seemed obvious" — exact anti-pattern from the rulebook.

### 7. Build order: deploy-before-migrate
- **What we did first:** Wrote migration file + deployed code that reads new columns in the same batch, *then* asked the user to run the migration.
- **What we should have done first:** Migrate DB → deploy code. The correct order prevents a window where the deployed code's SELECT fails because columns don't exist.
- **Cost:** Soft — `try/catch` saved us this time; a more dynamic feature would've had visible breakage.
- **Pattern:** Serial tasks not ordered by dependency.

### 8. Serial execution where parallel was available
- **What we did first:** Built Batches A, B, C, D sequentially in the main thread.
- **What we should have done first:** Each batch was independent — file-level dependencies didn't overlap. Ashish's rulebook says 3 parallel build subagents for non-trivial work. Batch A + B touched the same file (`/app/index.html`) so couldn't parallelize, but C (new migration + API) and D (new `/api/tts.js` + client fallback) were independent and could have shipped faster.
- **Cost:** Overall cycle time.
- **Pattern:** Serial as default when parallel was available.

---

## cross-project pattern to propagate

The dominant root cause across **4 of 8 misses (#1, #2, #3, #4):** treating LLM training-data knowledge of third-party APIs/platforms as ground truth instead of hitting the API once first.

Going forward, for any feature that integrates a new external API *or* depends on a platform-default setting:

1. Write a 10-line script that calls the API with the user's real key and prints the response.
2. Inspect the response. Confirm the specific field, voice, limit, or template actually matches what we're about to build against.
3. Only then commit to implementation.

This is exactly what Ashish's *"research before designing"* rule was meant to prevent. Now also captured in `~/.claude/.../memory/feedback_engineering_process.md` — which see.

Secondary pattern (#5): *curl HTTP 200* is not verification of a UI feature. Use playwright/browser tools. For UX changes specifically, the check is "a human didn't wince," which requires eyes — manual or automated.

---

## 2026-04-25 (evening) — Paddle live + landing redesign + trial ignition

Pivoted the same day from sandbox + waitlist-primary to live checkout + "Kaya is open." Major velocity session. Several new-class failures worth capturing.

### 1. Platform credentials: assumed shapes, got wrong shapes
- **What we did first:** Asked the founder for "the Paddle webhook signing secret." They sent the Notification Destination *ID* (`ntfset_01kpz...`), which is displayed right above the signing secret field. We didn't specify where to look, so they sent the visually-prominent one.
- **What we should have done first:** Given a precise UI instruction the first time: "On the destination page, look for the field labeled *Secret key* or *Signing secret* — it needs a Reveal click. It starts with `pdl_ntfset_`."
- **Pattern:** when asking a non-API-native founder for a platform credential, name the field label exactly and describe where on the screen it appears. "The secret" is ambiguous if two things on the page look like secrets.

### 2. Vercel env pull for production returns empty (security change)
- **What we did first:** Ran `vercel env pull --environment=production` to grab the Resend + Supabase keys for a local test-fire script.
- **What we should have done first (or known earlier):** Vercel's CLI stopped exposing encrypted production values via `env pull` — only development env returns the actual strings. Prod values read as `""` in the downloaded `.env`. The runtime still has them; the CLI doesn't.
- **Cost:** One confused test-fire run + re-pull from the dev env.
- **Pattern:** platform CLIs quietly change their security posture. Don't assume a command that worked last week still exposes the same data. Re-verify on first failure; don't chase the code.

### 3. The "right to win" founder section can't be AI-written
- **What we did first:** Asked the agent to write `SUBMISSION.md`. Told it to leave "right to win" as a placeholder.
- **What we should have done first:** Nothing — this one was correct. The agent refused to invent founder background, which is the right call. Keeping this in learnings as a *pattern to preserve*: when a doc section depends on lived experience (founder story, product story, user interviews), the agent MUST NOT fill it in with plausible guesses. Scaffold it + flag it as a placeholder for human input.

### 4. Doc restructure driven by user frustration with monolithic PROJECT.md
- **What we did first:** Kept dumping everything into `PROJECT.md` — POC checklist, success metrics, telemetry plan, quality loop, tech stack, known issues, V2 parking lot. Ended up at 290+ lines and the founder couldn't find "what's the master doc?"
- **What we should have done first:** Split docs earlier, as soon as PROJECT.md crossed ~150 lines. A single doc that tries to be scope-tracker + decisions-log + research + API reference + design system is too many jobs. Today's split into `PROJECT.md` (thin master) + `POC.md` / `API.md` / `DESIGN.md` / `RESEARCH.md` should have been Session 2 hygiene, not Session 20.
- **Pattern:** when a master doc's table of contents has more than 7 top-level sections, split.

### 5. Delegation to parallel agents when user says "in parallel"
- **What we did well:** The founder's "do it in parallel" prompt was taken literally — parallel build agents for DB + auth + copy (earlier session), parallel agent for landing redesign + waitlist blast endpoint while I wrote rubric analysis in main thread (this session). Halved wall-clock on multiple batches.
- **What could be better:** Second review passes got skipped when time pressed. The process rule says "pass two reliably finds 1-2 more issues pass one missed" — and we proved it earlier with the mobile overflow + pageerror. In late-session sprints the trade between ship-speed vs. review-coverage keeps pulling toward ship. Acceptable for friends/family; not acceptable when real customers land.

---

## cross-project patterns to propagate (update)

Added since last entry:
- **Name the platform UI field exactly** when asking a non-API founder for credentials. Describe what it looks like on screen, not just what it does.
- **CLI security behavior drifts.** Re-verify permissions + output on each use-session, especially for secrets.
- **Doc monolith threshold** — when a top-level TOC exceeds 7 items, split. Don't wait until the founder asks "where's the master doc?"

---

## 2026-04-25 (late) — welcome email hook: Edge fire-and-forget bug

### what we did first
Wrote `/api/signup-complete.js` as an Edge function that did `sendWelcomeEmail(user.id).catch(() => {})` fire-and-forget, then returned `200 {ok:true}`. Shipped. Fresh signups got a 200 response but no email.

### what we should have done first
`grep -i "edge.*fire\|fire-and-forget\|waitUntil" ~/.claude/.../memory/feedback_platform_gotchas.md` **before writing the Edge endpoint**. That file has **gotcha #18 verbatim**: *"Fire-and-forget promises on Edge may be killed before resolving. If you return a Response while a `.catch(() => {})` is still pending, Vercel can terminate the function."* One 10-second grep would have prevented the entire bug.

### cost
Five rounds of downstream debugging — checked deploy, checked env vars, checked client-side hook, added `keepalive:true` on the client (correct but unrelated fix), asked user to run DevTools traces and SQL queries. Meanwhile the root cause was a documented platform constraint we already owned.

### pattern
**Had the rule in memory, didn't check memory before writing.** Classic "knew it but didn't apply."

### rule going forward
**Before writing code for any of the 5 platforms we have gotcha entries for (Paddle, Supabase, Vercel, Resend, ElevenLabs, Sarvam), grep `feedback_platform_gotchas.md` for the specific context first.** Not after the bug. Before.

The engineering-process rulebook (full text now in `./CLAUDE.md`) says *"research before designing — grep before you design, don't guess at platform constraints."* This was a textbook violation.

---

## 2026-04-26 (continued) — UX sweep + pricing/practice/dashboard fixes

Hours after the telemetry-pipeline ship, founder ran a UX audit across the live product (landing + pricing + dashboard + practice + consent + signup). Caught 8+ basic-UX misses I should have caught myself. This retro is mostly about the **pattern of misses**, not the individual fixes.

### 1. Visual decoration as a crutch for prose I wasn't confident in
- **What we did first:** kept reaching for visual elements when copy felt thin — B1→B2 callout banner in hero, sticky €5 founding banner on dashboard, term-chips floating below the "Medical vocabulary" Why card.
- **What we should have done first:** *if the prose feels weak, the fix is to trust it or rewrite it — never decorate around it.* Tells that decoration is a crutch: (a) doesn't translate/click/explain, (b) breaks consistency with siblings (1 card has chips, 3 don't), (c) can't articulate what it conveys beyond the prose.
- **Cost:** 3 user roundtrips to revert each one + permanent rule #10 in `CLAUDE.md` to lock the pattern.
- **Pattern:** reaching for visual filler is the wrong instinct in 100% of cases observed this session.

### 2. Codified rules don't apply themselves — I have to apply them to my *next* ship
- **What we did first:** codified UX hygiene rule #6 (*pre-flight self-walkthrough for any /app/\* page*). In the same session, shipped landing changes that failed a sibling rule (nav-vs-content alignment — clicking "For hospitals" jumped past "FAQ" because the nav order didn't match page order).
- **What we should have done first:** treated rule #6 as *self-applying* — every codified rule must run against the very next thing I ship, including across page-boundaries the rule's text doesn't literally enumerate.
- **Cost:** founder had to point out *"are the headers of the webpage aligned to the content of the homepage?"* — basic UI/UX I should have caught. Net: extended rule #6 to all user-facing pages + added meta-clause "self-applying".
- **Pattern:** codification is necessary but not sufficient. The user catching what I should have caught is a process bug. Now in central memory as a core principle.

### 3. Confused "what gets rubric points" with "what makes the product better"
- **What we did first:** when ranking top-5 rubric moves, proposed surfacing the B1→B2 policy change *in the hero*. Logic: rubric L5 says *"visible in the product"*, hero is highest-eyeball surface. Founder shipped on my recommendation.
- **What we should have done first:** run a *user-vs-judge filter* — the hero is for a caregiver who came to translate German, not for a rubric judge looking for L5 evidence. Telling the user about the market they're already in is submission-bait, not user-bait.
- **Cost:** founder caught it: *"i was optimizing for rubric points, not for the hero."* Reverted.
- **Pattern:** when a rubric-driven move requires user-facing content changes, the user-vs-judge filter is non-optional. Now UX hygiene rule #5.

### 4. "Default is simple" — over-engineered the patient-resume scope
- **What we did first:** v1 of `PATIENT-DASHBOARD-SCOPING.md` proposed stable per-patient UUIDs (to handle hypothetical same-initials collisions) and a 2-hour "soft-resume" window (to skip full consent on continuous shifts).
- **What we should have done first:** simplest design that solves the *actual* problem — initials as the join key (no UUID), consent always fresh per GDPR Art 9 (no time-windows), metadata persists perpetually until "Clear history" (no expiry). Founder: *"a simple product solving real problems always will win the market in the long run."*
- **Cost:** v1 doc drafted, founder pushback simplified to v2. Net: 3 build slices collapse to 1 (~2h scope), single-metric POC, two locked decisions instead of five.
- **Pattern:** complexity is added in response to *observed* problems, never pre-emptively. Now in central memory as a principle.

### 5. Section content drift — same value prop in two places, term counts misaligned
- **What we did first:** "On the shift floor" features section and "Why Kaya" section both listed medical-vocabulary and privacy as differentiators. Plus a quiet bug: Why said "1,000+ terms", Features said "2,000+ care-specific terms" — same metric, two different numbers.
- **What we should have done first:** each section gets a one-line role declaration (e.g. *Why = comparative positioning*, *Features = concrete capabilities*); numbers and concrete claims resolve to ONE canonical value across the site.
- **Cost:** founder caught the redundancy + the term-count drift. Two cards removed from Features; canonical "1,000+" used everywhere. Now UX hygiene rule #9.
- **Pattern:** content drift between sections happens silently as features evolve. Without a per-section role declaration, sections converge on the same claims and quietly contradict each other on numbers.

### 6. Inconsistent layout drift across signed-in pages
- **What we did first:** translator had back-to-dashboard in a `mode-nav` block under the topbar; practice had it in a footer-note at the bottom. Two patterns for the same affordance.
- **What we should have done first:** one placement for back-to-dashboard, codified. Picked translator's pattern (mode-nav under topbar) and applied to practice in the same change.
- **Cost:** founder caught the inconsistency directly. Now UX hygiene rule #2.
- **Pattern:** when the same affordance lives in different places across sibling pages, it's drift. Codify the placement once.

### 7. Alarming `alert()` popup on a routine event
- **What we did first:** end-of-session showed a JS `alert()` saying *"Session ended. N translations recorded on this device."*
- **What we should have done first:** modal alerts are for **blocking errors only**. Routine state transitions (session ended, item saved) get inline state changes — banner re-render, toast, button state flip. *"Translations recorded on this device"* alarmed users who heard "recorded" as "transmitted" — even though it was localStorage-only. Language matters.
- **Cost:** founder: *"it may just alarm the users — again why was it added."* Removed. UX hygiene rule #4.
- **Pattern:** what feels like "confirming feedback" to the developer can read as "something concerning happened" to the user.

### 8. Practice scoring too lenient on missed concrete facts
- **What we did first:** generic LLM rubric — "be generous on wording, strict on missed clinical content." Result: a learner who wrote *"the patient fell"* for the reference *"Mr Schmidt fell this morning"* (missing both the patient name AND the time) scored 9/10.
- **What we should have done first:** rubric must explicitly enumerate *concrete clinical facts* (patient identifiers, times, body parts, dosages, severity qualifiers, condition specifics, action specifics) and downgrade for each one missed. In care, a missed name or time is a clinical risk, not a stylistic detail.
- **Cost:** founder: *"the user got two parts wrong still got a 9/10 — doesn't seem to be the right scoring mechanics."* Tightened `SCORING_SYSTEM_PROMPT` with explicit fact enumeration + worked example.
- **Pattern:** generic scoring rubrics are too forgiving for clinical contexts. The domain dictates the strictness.

### 9. Stale copy referring to removed fields
- **What we did first:** consent page's "What we store" disclaimer mentioned *"your name (if you entered one)"* but the consent form has no name field (caregiver name is captured during onboarding, not consent).
- **What we should have done first:** when removing a form field, grep for prior copy referencing it. Update or strip in the same change. UX hygiene rule #3.
- **Pattern:** features evolve faster than copy. Stale text accumulates silently. Pre-merge stale-copy audit is the structural fix.

### 10. Basic UX-grid layout — dedup left empty cells
- **What we did first:** dedup pass earlier in the session removed 2 cards from "On the shift floor" (redundant with Why-Kaya). Result: 4 cards in a 3-col grid → 2 empty cells in the second row. Visually broken.
- **What we should have done first:** when removing items from a grid, verify the remaining count fits the grid template cleanly. Otherwise change the grid (3-col → 2-col) or backfill with relevant content.
- **Cost:** founder: *"missing tiles — basic UX level miss not expected and here if at all there was something important it was that it is loaded with german dialects info."* Rebuilt to 6 cards (2x3).
- **Pattern:** dedup operations need a grid-fit check post-edit. Covered by UX hygiene rule #6 (pre-flight self-walkthrough) once it's truly self-applying.

---

## cross-project patterns to propagate (update)

This session reinforces and adds to the principle set:

1. **Decoration is never the answer** — when prose feels weak, fix the prose, not the visual layer. (UX hygiene rule #10 in `CLAUDE.md`; reinforces "long-term product experience trumps short-term wins" in central memory.)
2. **Codified rules apply to the very next ship** — not just future ones. Failing your own freshly-codified rule is a process bug. (New core principle in central memory.)
3. **Default is simple; complexity is earned by observed problems** — not by hypothetical ones. UUIDs, time-windows, retention policies, soft-confirmations all need a real-world failure case before they earn a place. (New core principle: "Simple solutions to real problems beat complex ones long-run.")
4. **User-vs-judge filter on every user-facing change** — rubric/conversion/signup-shaped moves that hurt how the product feels are net-negative even when they look like + on a scoreboard. (UX hygiene rule #5; central memory: "Long-term product experience trumps short-term wins.")
5. **The user catching what you should have caught is a process bug** — extend rules to cover the surfaces they'd naturally apply to, even if the rule's text only enumerates a subset.

These five layered guards target the same failure: shipping work that compounds trust, not work that scores high in the short term. Now baked into `CLAUDE.md` (project) UX hygiene rules and `feedback_engineering_process.md` (central memory).

---

## 2026-04-26 — founder-report telemetry pipeline (commit 76a32df)

22 files: `translation_events` + `ui_events` tables, `/api/telemetry` + `/api/ui-event`, anon-session cookie, derived views (`user_lifecycle_state`, `voice_meter_warm`, `should_have_paid`), `pipeline_health` heartbeat, `event_insert_errors` capture. Preview deploy, end-to-end smoke green.

### 1. Process win — full discipline ran end-to-end
- **What we did:** Scoping doc → 3 parallel build agents → 3 parallel review agents → fix pass. Review caught 8 blockers + 14 should-fixes; all fixed before ship.
- **Why it mattered:** Slice A blockers B1+B2 were silent-data-loss bugs — the emit path swallowed failures and dropped rows missing `anon_session_id`. Without review, those would have shipped and we'd be debugging "why is half the funnel empty" next week.
- **Pattern:** evidence the 3+3 process pays for itself on data pipelines specifically. Silent data loss is the failure mode that doesn't surface in smoke tests.

### 2. Scale-aware exception applied (not an override)
- **What we did:** Skipped the second review pass at POC scale after explicit pushback + user agreement. Captured the exception in `feedback_engineering_process.md` with the three guard conditions.
- **What this is NOT:** a permanent loosening of the rule. The default for non-trivial work stays the full 6 steps. The exception is scale-conditional and reverts once Kaya has meaningful active-user volume.
- **Pattern:** when proposing to skip a step, the principle stays canonical and the exception gets named explicitly with conditions. "We skipped because POC" is fine; "we skip from now on" is not.

### 3. "Solve structurally" principle codified
- **What surfaced:** Env-var gap on Vercel Preview — vars existed on Production but not Preview. Two paths: (a) extend env vars to Preview structurally, (b) one-off promote-to-prod for this deploy.
- **User chose:** (a), with the rule *"we always solve structurally as a principal."*
- **Now in:** `feedback_engineering_process.md` core principles, top of file. Future option-presentation should surface the structural fix as recommended even when it costs more upfront.
- **Pattern:** when offering options, name the structural one and recommend it. The cheap workaround usually loses on second-order cost.

### 4. Process failure — research-before-designing skipped on Vercel CLI
- **What we did first:** Wrote `for V in $VARS; vercel env add ...` loop without first running ONE `vercel env add` to confirm the command shape worked.
- **What we should have done first:** A single-var test call. Failed twice — bash word-splitting on the loop, then `git_branch_required` constraint that's enforced in agent-mode but not documented in `--help`. Cost ~3 retries before falling back to the direct API.
- **Pattern:** the research-before-designing rule applies to CLI tooling too, not just external APIs. One throwaway invocation before a loop.

### 5. Process failure — pre-flight didn't check env-var environment scope
- **What we did first:** Pre-flight verified env var NAMES matched what the code reads. Did not verify they were bound to the Preview environment specifically.
- **What we should have done first:** For environment-scoped deploys (Preview vs Production vs Development), pre-flight must check the binding, not just the existence.
- **Cost:** Real failure surfaced only at first POST against the preview URL.
- **Pattern:** "env var exists" ≠ "env var exists in the environment this deploy will run in." Treat them as separate checks.

### 6. Platform learning — Vercel preview SSO bypass
- **What we found:** The project had a pre-existing automation bypass token discoverable via `GET /v9/projects/{id}` API. Sending `x-vercel-protection-bypass: <token>` header lets server-to-server clients hit preview URLs without SSO. The query-string variant (`?x-vercel-protection-bypass=...`) 307-redirects and drops POST bodies — header-only.
- **Pattern:** propagated to `feedback_platform_gotchas.md` for cross-project use.

### 7. Platform learning — sendBeacon body not parseable in Playwright
- **What we found:** `request.postData()` returns `null` for `sendBeacon` calls inside Playwright route handlers — the body is opaque. Verify via response status + URL pattern instead of body inspection.
- **Pattern:** propagated to `feedback_platform_gotchas.md` for cross-project use.

---

## cross-project patterns to propagate (update)

Added since last entry:
- **Solve structurally as default.** When two paths exist, recommend the source-fix. Now in `feedback_engineering_process.md` as a core principle.
- **CLI tooling counts as a "platform" for research-before-designing.** Run one before looping.
- **Environment-scoped pre-flight.** For Preview/Production/Development, check binding to the target env, not just existence.
- **Vercel automation bypass + Playwright sendBeacon caveat** — both moved to `feedback_platform_gotchas.md`.
