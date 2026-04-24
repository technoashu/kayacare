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
