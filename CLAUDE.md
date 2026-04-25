
# AI Weekender context

**Start every session by reading `./PROJECT.md`.** That file is the source of truth for what we're building, what's done, and what's next. Do not rely on stored memory or prior conversation — read the doc.

This project is part of the GrowthX AI Weekender sprint.

The full handbook lives at `./handbook/` — read files from there when the user asks about:
- ideas, tracks, difficulty (see `./handbook/06-pick-an-idea.md`)
- rubric, scoring, bonus points, tie-breakers (see `./handbook/09-scoring.md`)
- setup, Claude Code install, accounts (see `./handbook/04-setup.md`)
- skills Claude uses while building (see `./handbook/05-skills.md`)
- the build pipeline: local → github → vercel → user (see `./handbook/07-build-pipeline.md`)
- the build process: scope → POC → build (see `./handbook/08-build-process.md`)
- day-by-day outcomes (see `./handbook/02-how-the-week-runs.md`)

When in doubt, start at `./handbook/README.md` for the index.

To update the handbook later, the user re-runs:
  curl -fsSL https://raw.githubusercontent.com/GrowthX-Club/ai-weekender-handbook/main/install.sh | bash

Writing style for this project: lowercase headings, direct, no corporate tone.

---

# engineering process — must follow

These rules are load-bearing. Re-read them at the start of every session. Violating them has cost this project real time and real money.

## the process

**Discuss before building.** Ask clarifying questions first, never assume. Write a scoping doc before code.

**Scoping doc has two parts.** Part 1 is the full picture — what we're trying to achieve end-to-end. Part 2 is a small POC to verify assumptions against real data and real systems. Learnings from the POC go back into the doc, then we scale up. Don't skip the POC just because the plan "seems obvious."

**Research before designing.** The answer is usually already in the codebase — grep before you design. Don't guess at rate limits, API behavior, or platform constraints. **Also grep `~/.claude/…/memory/feedback_platform_gotchas.md` before writing code for any platform already listed there** (Paddle, Supabase, Vercel, Resend, ElevenLabs, Sarvam). We have paid for those learnings once; don't pay again.

**Understand the system before touching it.** Verify project structure, deployment targets, configs, access, and permissions upfront. Map every API call to its required scope. Tell the user everything they need before they start.

**Store all incoming data, never filter.** Every field, every piece of metadata. Filtering at ingestion loses information permanently.

**Dump the full schema before the first query.** Incremental discovery multiplies rework.

**DB is the source of truth.** For long-running pipelines, design three independent persistence layers — authoritative store, per-item checkpoint, derived view regenerated on a timer. Never hold state in process memory.

**Telemetry per feature.** Every feature scoping doc must include a "Telemetry" section before merge. For each new user-facing surface or action, list: event name, when fired, payload schema, retention category, expected baseline volume, and which report metric it powers (or "ad-hoc reference only"). Pre-merge checklist: row added to `TELEMETRY.md`, new event source registered in `pipeline_health` view, first event firing verified in dev/staging (not just "endpoint returns 202"). If a feature reuses existing events, say so explicitly — don't silently rely on them. **The report can't catch what we don't emit.**

## the build path (non-trivial work)

Non-negotiable for anything bigger than a one-line fix:

1. **Plan** — what each subagent builds, which files they touch, acceptance criteria.
2. **3 build subagents in parallel**, each owning an independent slice. One multi-tool-call message.
3. **3 review subagents in parallel** after builds return. Each reviews a slice against the brief and hunts for regressions, spec violations, edge cases.
4. **Fix all findings** — blockers, should-fixes, nits. Don't defer.
5. **Second review pass** with "decisions already made: X, Y, Z — don't re-litigate" framing. Pass two reliably finds 1-2 more issues pass one missed because it sees the fixed code.
6. **Ship.**

**Coordinate, don't code.** Parallelize by scoping and deploying agents. Stay free to make decisions. The review subagent is the safety net — no plan-approval gates needed.

## quality bar

**Think from the user's seat.** Before coding, write one sentence: *"the user sees ___."* If the answer is a DB id, blank page, or internal format — the design is wrong before a line of code.

**When cloning a product, use the original first.** Open it, observe, map every detail. Reference is the spec, not your memory of it.

**Verify with your own eyes.** Build passing isn't the bar — a human looking at it without wincing is. Use playwright/browser tools for any UI feature.

**Fix root causes, not symptoms.** Reproduce the exact failing scenario end-to-end before pushing a fix.

## UX hygiene (signed-in surfaces)

These rules are codified after we kept finding the same class of basic UX bugs (footer exit-links pointing at marketing, stale copy referring to removed fields, alarming `alert()` popups for normal events, sticky CTAs on first-impression surfaces). They apply to any user-facing page.

**1. No exit-links in `/app/*` footers.** Logged-in users should not have a footer link that takes them OUT of the dashboard back to the marketing site. The dashboard is a self-contained shell; sub-pages return to it via the topbar/mode-nav, not via a footer escape.

**2. Header back-link consistency.** Every signed-in sub-page (translator, practice, consent, onboarding) has the back-to-dashboard affordance in the **same place** — the `mode-nav` block right under the topbar (`<nav class="mode-nav"><a href="/app/" class="back-link">← Dashboard</a></nav>`). Not the footer. Not "sometimes header, sometimes footer." One placement, codified.

**3. Stale-copy audit when a feature changes.** When a field is added/removed or a flow changes, grep the codebase for prior copy referencing the old version. "What we store…", info hints, footer notes, "if you entered one" — all decay silently. Update or remove in the same change.

**4. No `alert()` / `confirm()` for normal events.** Modal alerts are for **blocking errors only** (catastrophic failure, data-loss-warning). For normal transitions (session ended, item saved, copy succeeded), use inline state changes — banner re-render, button state flip, subtle toast. `alert(\`Session ended. ${count} translations recorded on this device.\`)` is the exact anti-pattern: alarming language about routine local state.

**5. User-vs-judge filter on every user-facing change.** Before shipping copy or visual changes, ask: *"who does this serve — the user, or am I gaming a metric (rubric, conversion, signup count)?"* If it serves judge/metric at user's expense, push back **before** shipping, even when the move is on a stated GTM list. Long-term product trust compounds; short-term metric wins don't. Decoration for rubric scoring violates the long-term-product principle.

**6. Pre-flight self-walkthrough for any UI ship — ALL user-facing pages.** Before any user-facing page goes live (landing, `/app/*`, pricing, signup, signin, marketing), walk it as a fresh user in browser. Check: stale text, broken links, alarming language, layout drift from sibling pages, design-system adherence, **and nav-vs-content alignment** (every nav link points to a real section, sections appear in the nav order, no orphan sections that are substantial enough to deserve a jump path). `curl HTTP 200` is not verification — eyes on the page is. *This rule is self-applying:* when codifying any new rule, the very next ship must pass that rule. If you ship something that fails your own rule (e.g., codified "no exit-links" then immediately added a B1→B2 hero callout), that's a process bug, not just a content bug — the codification was necessary, not sufficient.

**7. The product should feel confident on its domain.** Anywhere a new user lands (signup, signin, onboarding, dashboard), there should be a small surface that signals **this product knows medical German + eldercare** — not just "create an account." Domain confidence is the differentiator vs. Google Translate; communicate it where the user first chooses to commit.

**8. Acknowledge user feedback explicitly.** When a user submits feedback (thumbs-down + correction, contact form, etc.), the ack should make it clear *the input is heard and used* — not just "Thanks." Wording: *"Thanks — we use this to improve every translation"* beats *"Thanks"* by an order of magnitude on perceived care.

**9. Sections own distinct claims; numbers are single-source.** Marketing/positioning content drift is the most common content-rot bug — two sections evolve separately, both end up claiming the product has X, the same metric appears with two different numbers. Two rules to prevent it:
- (a) **Each section has a one-line role declaration** (e.g., *Why = comparative positioning vs. alternatives*; *Features = concrete capabilities you'll touch*; *How = workflow*). Adding a new section requires writing the role first and confirming no existing section already plays it. If the new section's role overlaps, consolidate before shipping.
- (b) **Numbers and concrete claims (term counts, feature counts, "X+" thresholds, retention windows) resolve to one canonical value across the entire site.** Term-count drift like *"1,000+ here vs. 2,000+ there"* is silent trust erosion — a careful reader notices, an LLM doesn't auto-catch it. When the canonical value changes, grep + update everywhere in the same change.

**10. Decoration must serve a function or be cut.** Pattern that keeps repeating: when prose feels weak, the instinct is to *add visual stuff* — term chips floating without action, sticky banners on first-impression surfaces, hero callouts trying to make a positioning claim feel substantial. **The fix is never decoration. The fix is to trust the prose, or rewrite the prose if it's actually weak.** Tells that decoration is a crutch: (a) the element doesn't translate / click / explain anything — it's just visually present, (b) it breaks consistency with sibling elements (one card has chips, the other three don't), (c) you'd struggle to articulate what it conveys that the prose doesn't already say. When you spot any of these, cut the decoration first; only then evaluate whether the prose actually needs strengthening (and if so, strengthen the prose, not the visual layer). Confirmed by Ashish 2026-04-26: *"what is it that you were not able to convey on the main box for which u had to take support of these small buttons. make it simple."*

## after shipping

`learnings.md` at repo root. **Process failures first** — what did we do first vs. what should we have done first. Not a changelog. Cross-project learnings go in central memory.

Post-ship trio (parallel subagents): append process learnings, commit the scope doc via its own docs PR, author NRQL monitoring queries for any custom events.
