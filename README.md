# Kaya

> Real-time German ⇄ English translator built for migrant caregivers in German eldercare.
> Medical vocabulary, dialect handling, confidence labels, on-device patient sessions.
>
> **GrowthX AI Weekender — Revenue track**

**Live at:** [https://kayacare.app](https://kayacare.app)
**Submission evidence:** [`SUBMISSION.md`](./SUBMISSION.md)
**Master doc:** [`PROJECT.md`](./PROJECT.md) — read this first for current state, what shipped, and what's next.

---

## doc map (for judges)

| doc | what it covers |
|---|---|
| [`PROJECT.md`](./PROJECT.md) | Master state — what's live, what's next, GTM moves, roadmap. **Read first.** |
| [`SUBMISSION.md`](./SUBMISSION.md) | Rubric evidence — pain, SOM, right to win, why now, moat, pricing, current state. |
| [`POC.md`](./POC.md) | POC scope + checklist (✅ / 🟡 / ⬜) per feature. |
| [`API.md`](./API.md) | Every endpoint in `/waitlist/api/*` + cross-cutting patterns. |
| [`TELEMETRY.md`](./TELEMETRY.md) | What we measure — tables, views, event categories, SQL queries. |
| [`PIPELINE.md`](./PIPELINE.md) | Engineering decision log (STT, translation, glossary, TTS, payment, telemetry). |
| [`DESIGN.md`](./DESIGN.md) | Design system + page inventory. |
| [`RESEARCH.md`](./RESEARCH.md) | Persona, pain evidence, SOM math, open research questions. |
| [`COMPETITORS.md`](./COMPETITORS.md) | Per-competitor teardowns (Care to Translate, Google Translate, DeepL). |
| [`POC-USER-STORIES.md`](./POC-USER-STORIES.md) | Screen-by-screen user flows (US-1 through US-16). |
| [`learnings.md`](./learnings.md) | Per-session retrospectives — process failures + what we changed structurally. |
| [`CLAUDE.md`](./CLAUDE.md) | Engineering process rulebook (UX hygiene, parallel-agent build path, quality bar). |
| [`PATIENT-DASHBOARD-SCOPING.md`](./PATIENT-DASHBOARD-SCOPING.md) | Scoping doc for the in-flight patient-resume redesign (POC slice). |
| [`archive/`](./archive/) | Historical scoping + research notes that informed the canonical docs. |

---

## verifiable evidence (run yourself)

The Supabase schema is in [`waitlist/supabase/`](./waitlist/supabase/). Operational queries the founder runs daily are in [`waitlist/supabase/monitoring.sql`](./waitlist/supabase/monitoring.sql). Canonical SQL one-liners in `TELEMETRY.md` answer:

- Signup + first-use counts (lifetime + last 4 days)
- Signin drop-off funnel (8 steps)
- Paid users (founding members)
- Unmatched Paddle transactions
- Practice attempt totals per user
- `pipeline_health` heartbeat across every event source

---

## stack at a glance

- **STT:** Groq Whisper-large-v3-turbo
- **Translation primary:** Gemini 2.5 Flash-Lite (with eldercare glossary in system prompt)
- **Translation fallbacks:** Groq Llama-3.3 70B → MyMemory → Helsinki-NLP
- **TTS:** Sarvam (primary, Indic voices) → ElevenLabs (English fallback) → Web Speech API
- **Auth + DB:** Supabase (EU region) — email + password, RLS-scoped tables, service-role server-side
- **Email:** Resend (EU region) via custom SMTP
- **Payments:** Paddle (live, €5 founding-member one-time) — HMAC-signed webhook
- **Telemetry:** `translation_events` + `ui_events` + derived views + `pipeline_health` heartbeat
- **Hosting:** Vercel Edge Functions
- **Frontend:** Vanilla HTML / CSS / JS — no build step, no framework, mobile-web-first

---

## quick links

- **Try the translator** (no signup): [kayacare.app/app/translator/](https://kayacare.app/app/translator/)
- **Pricing:** [kayacare.app/#pricing](https://kayacare.app/#pricing) (in-page) or [kayacare.app/pricing.html](https://kayacare.app/pricing.html)
- **Hospital partnerships:** partner@kayacare.app
- **Direct contact:** hello@kayacare.app
