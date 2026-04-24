# Kaya — source of truth

> **Read this first in every session.** Update it when we ship a milestone or change scope.
> If something here disagrees with the code, the code wins — fix this doc.
> Last updated: 2026-04-25 (evening)

---

## what kaya is

Kaya is a real-time **German ⇄ English translation web app for caregivers** working in German elderly care homes — built for non-native speakers at roughly A1–B2, with medical context, dialect handling, and a practice mode their B1 course didn't cover.

---

## who it's for

Migrant caregivers in Germany — imported from India, Philippines, Indonesia, Morocco, Tunisia, Latin America, Hungary, Poland, Brazil. They assist doctors and nurses at home visits or in hospital facilities. Generally young, often in a ladder role. They've taken German courses but struggle with medical vocabulary, regional dialects, and elderly speech patterns. Mobile-web users, often one-handed, mid-shift.

Google Translate fails them because it has no medical context, no dialect handling, and no patient-level workflow. See `RESEARCH.md` for the persona in full, workforce context, and competitive detail.

---

## pricing + business model

Freemium: free tier (30 voice minutes / month) → **€2/month** upgrade once retention is proven. **€29/year founding-member plan** for early supporters. Paddle handles checkout. No credit-card trial gating — the whole app is usable on the free tier.

---

## state as of now — POC is live, open to paying customers

As of 2026-04-25 evening, Kaya is **live at https://kayacare.app with real paid checkout**. Waitlist blast sent to the 15 members. Everything in `POC.md` reflects that live state.

**what's shipped + working today:**
- Auth (email + password + forgot-password with recovery-link auto-jump)
- Hard whitelist gate; waitlist members auto-whitelist on signup via DB trigger
- Post-login dashboard at `/app/`, translator at `/app/translator/`, practice v2 at `/app/practice/` (flip-card + server-persisted scores)
- Onboarding with skip-for-now; signin drop-off telemetry table + funnel view
- Output language picker v2 (English + German featured pills + searchable rest)
- Sarvam TTS (primary) + ElevenLabs fallback
- Paddle live checkout + signed webhook → `paid_at` / `paid_tier` on `public.users`
- Pricing page paid-state (signed-in paid users see "You're a founding member")
- Welcome email via Resend on first successful translation (CAS-guarded dedupe)
- Waitlist blast endpoint (secret-gated, idempotent via `blast_sent_at`)
- Landing page redesigned: healthcare-specialist positioning, "Get started" CTA, partner section (`partner@kayacare.app`), GDPR badge
- Resend SMTP routing for Supabase Auth emails; branded "tap here to continue" email template

**what's still open (prioritized):**
- `partner@kayacare.app` alias — needs to be set up in Cloudflare Email Routing or host
- Back-translation confidence check
- Server-side medical-term validators (glutanimate + ICD-10-GM)
- Thumbs up/down on translation output
- WhatsApp / email share buttons on output
- Gold-standard eval dataset (native-DE reviewer required)
- Scale glossary from 93 → ~1000 via MeSpEn filtered

---

## roadmap — what's next

Priorities beyond the POC checklist in `POC.md`:

1. **Translation quality loop** — ship thumbs UI + build the gold-standard eval set + wire the `/api/telemetry` endpoint. Without this we can't tell a regression from noise.
2. **Medical-term validation** — back-translation confidence check + glutanimate/ICD-10-GM validators. Catches the "Fieber → fire" class of error that LLM self-reported confidence misses.
3. **Glossary scale-up** — 93 → ~1000 pairs via filtered MeSpEn. Plan in `PIPELINE.md`.
4. **Feature gating on `paid_at`** — app features currently aren't gated; pricing page hides the CTA but that's it. Close the loop for real monetisation.
5. **User interviews** — 3+ before making any claim about pain severity beyond "waitlist signal." See `RESEARCH.md` open questions.

---

## doc map

- [`POC.md`](./POC.md) — POC scope, checklist, success metrics, telemetry, quality improvement loop
- [`POC-USER-STORIES.md`](./POC-USER-STORIES.md) — screen-by-screen user flows (US-1 through US-12)
- [`API.md`](./API.md) — endpoint reference for `/waitlist/api/*`
- [`DESIGN.md`](./DESIGN.md) — design system (typography, palette, components) + page inventory
- [`RESEARCH.md`](./RESEARCH.md) — persona, pain evidence, competitive, SOM math, open research questions
- [`PIPELINE.md`](./PIPELINE.md) — engineering decision log (STT, translation, glossary, TTS, payment)
- [`SUBMISSION.md`](./SUBMISSION.md) — GrowthX AI Weekender submission evidence
- [`learnings.md`](./learnings.md) — per-session retrospectives
- [`eval/references.md`](./eval/references.md) — external reference corpora

---

## how we keep this doc fresh

**Rule:** this doc is the source of truth. Claude's memory is not.

- At the start of every session, Claude reads this file before doing anything else.
- When a POC checklist item changes status, update it in the same PR/change.
- When POC scope itself changes, update this doc **first**, then change the code.
- When a V2 feature gets pulled forward into the POC, move it up from the parking lot.
- If Claude finds the doc disagrees with the code, flag it to the user — don't silently edit the doc to match, because the code might be the bug.
