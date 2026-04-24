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
