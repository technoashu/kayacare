# Kaya — design system + page inventory

> Visual language, page tree, voice, and mobile rules.
> Last updated: 2026-04-25

---

## design system

### typography

- **Family:** Plus Jakarta Sans (Google Fonts)
- **Weights in use:** 400, 500, 600, 700, 800 + italic 400, 500
- **Fallback stack:** `ui-sans-serif, system-ui, sans-serif`
- **Import (used on every page):**

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&display=swap" rel="stylesheet">
```

- **Body:** 14.5–16px, line-height 1.55, antialiased.
- **Heading scale:** `h1` uses `clamp(24px, 5vw, 32px)`, weight 700, letter-spacing -0.02em. Headings in italic carry a secondary (sage-deep) colour — used for soft emphasis ("Hi, *Name*").

### colour palette

Canonical values, lifted from `/waitlist/app/index.html` (dashboard). Treat this block as the source of truth; every other page should match.

```css
:root {
  --jakarta: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;

  /* surfaces */
  --bg-page: #EEE9DF;
  --bg-card: #FBFAF5;
  --bg-alt:  #F5F0E6;

  /* ink */
  --ink:      #2A2A28;
  --ink-mute: #8E8676;
  --ink-soft: #5A4E42;

  /* sage — primary accent (brand, success, "looks right") */
  --sage:      #6E8E63;
  --sage-deep: #4C6445;
  --sage-soft: rgba(154,172,146,0.16);

  /* coral — upgrade CTA, "rough guess" warnings, brand pill */
  --coral:      #E89179;
  --coral-deep: #B8644A;
  --coral-soft: rgba(232,145,121,0.14);

  /* warn — amber for review/double-check */
  --warn:      #A67A3F;
  --warn-soft: rgba(232,180,120,0.22);

  /* hairlines */
  --line:        rgba(42,42,40,0.08);
  --line-strong: rgba(42,42,40,0.18);
}
```

### spacing, radii, shadows

- **Page container:** `max-width: 720px; margin: 0 auto;`
- **Page padding:** `20px 16px 60px` (tight at the top, generous at the bottom so fixed CTAs breathe).
- **Radii:** 12px for banners, 14–16px for cards, 999px for pills.
- **Borders:** 1px `var(--line)` at rest, `var(--line-strong)` on emphasis. Dashed line is reserved for "inactive" / "optional" states (e.g. the inactive session banner).
- **Shadows:** minimal. Glow-style box-shadow only on brand dot (`0 0 0 3px var(--sage-soft)`). Cards rely on border + background contrast rather than drop shadows.

### component patterns

- **Buttons**
  - `.btn-primary` — filled sage/coral, white text, 700 weight, uppercase letter-spacing 0.04em.
  - `.btn-ghost` — transparent background, `var(--line-strong)` border, ink text.
  - `.link-btn` — inline text CTA, underlined on hover, no chrome.
- **Cards**
  - `.card` — `var(--bg-card)`, `1px solid var(--line)`, 14–16px radius, 20–28px padding.
  - `.feature-card` — large clickable tile used on the dashboard (Translate / Practice). Equal weight, no hierarchy between the two.
- **Pills**
  - `.lang-pill` — language picker pills (English + German featured), sage accent when selected.
  - `.conf-pill` — confidence label on translation output (Looks right / Double-check / Not sure / Rough guess), colour-coded against the 4-tier palette.
  - `.medical-pill` — category tag in practice mode.
  - `.pill-tag` — brand accent ("BETA" / "POC") in coral.
- **Session banner** — two states (`--active` sage / `--inactive` dashed), 28px circular icon + label + timer. Persistent across `/app/` and `/app/translator/`.
- **Mic button** — large circular button, sage at rest, coral pulse while recording. Primary input affordance on the translator.
- **Flip card** — practice-mode card with 3D flip animation revealing accepted translation + per-card score + got/missed highlights.
- **Score strip** — top of `/app/practice/`, shows *"Today: N · Lifetime: M"* as secondary text.

---

## page inventory

All paths relative to `/waitlist/`.

### landing + marketing

| path | purpose | auth |
|---|---|---|
| `index.html` | landing page. Hero, personas, "how it works," FAQ, waitlist form + partner section. "Get started" is the primary CTA (healthcare-specialist positioning). | public |
| `pricing.html` | pricing + Paddle checkout. Hides CTA for signed-in paid users, shows "You're a founding member." | public |
| `thanks.html` | post-signup thank-you (waitlist confirmation). | public |
| `press.html` | press kit / media contact. | public |
| `privacy.html` | GDPR privacy notice. Legal — keeps GDPR wording intact. | public |
| `terms.html` | terms of service. | public |
| `impressum.html` | German legal imprint (required). | public |
| `refund-policy.html` | refund + cancellation terms. | public |

### app

| path | purpose | auth |
|---|---|---|
| `app/index.html` | **dashboard**. Greeting + two feature cards (Translate / Practice) + voice-minutes meter + optional patient-session card. | signed-in + onboarded + whitelisted |
| `app/signin/` | email + password sign-in. Whitelist-gate checked post-auth. | public (but blocks non-whitelisted post-auth) |
| `app/signup/` | email + password signup with OTP email verification. | public |
| `app/forgot-password/` | OTP-based password reset. Recovery link auto-jumps into the flow. | public |
| `app/onboarding/` | one-screen profile form (name, primary language, German level, app-consent tick) + skip-for-now. | signed-in |
| `app/consent/` | patient-consent capture (nickname, spoken language, care context, verbal-or-proxy consent). | signed-in |
| `app/translator/` | main DE ⇄ EN translator (mic + text + output-language picker + read-aloud). | signed-in + onboarded |
| `app/practice/` | flip-card practice mode v2 (per-card + today + lifetime scores). | signed-in + onboarded |
| `app/practice-preview/` | POC archive — pre-v2 practice flow. Kept for regression reference; not linked from nav. | signed-in |

---

## voice + tone

Match `CLAUDE.md`:

- **Lowercase headings** across all docs and in-app copy where practical.
- **Direct, plain words.** No jargon without a one-line explanation in the same sentence.
- **No corporate tone.** No "simply", "obviously", "as you can see", "seamless experience".
- **Honesty over polish.** If a feature isn't built, say "not yet" instead of hedging.
- **Match the reader's energy.** Caregivers on shift want one-tap, not three paragraphs of UX copy.

---

## mobile posture

- **Minimum viewport: 375px** (iPhone SE baseline). Overflow bugs at this width are tracked and fixed.
- Primary user is **one-handed on phone**, often mid-shift. Tap targets ≥ 44px. No hover-only affordances.
- `/app/` first render target: **< 1.2s on 4G**. Onboarded-state cached in localStorage keyed by user-id so we skip a Supabase round-trip on every subsequent page load.
- No desktop-only layouts. Widen gracefully past 720px via the page container but don't invent extra columns.

---

## email visual system

- **Inline styles only.** Gmail strips `<style>` blocks — everything lives on the element.
- **No images.** Copy-first. A logo image is a liability on dark-mode clients and in attachments-blocked inboxes.
- **From:** `Kaya <hello@kayacare.app>`.
- **Routing:** Resend for all product email (waitlist, welcome-on-first-translation, blast). Supabase Auth (signup OTP, password reset) routed through Resend via **custom SMTP** so the sender address matches the brand instead of `noreply@mail.app.supabase.io`.
- **OTP template:** plain-text code as the first readable line, huge monospace, zero decoration. The code must be copy-pasteable from any mobile mail client — no images, no CSS that could render as a non-copyable block.
- **Branded "tap here to continue" email:** used for email verification links. Simple, single-CTA, sage button.
