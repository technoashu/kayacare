# Kaya — Competitor Research

> Deep-dives on direct and adjacent competitors. One competitor per section.
> Last updated: 2026-04-25

---

## Care to Translate (caretotranslate.com)

**Source of this entry:** 7 screen-recordings of the web app (Preview Account: "Elderly Care") at app.caretotranslate.com + marketing site.
**Researched:** 2026-04-25
**Why it matters:** Most direct competitor to Kaya — medical translation for caregivers and patients, multi-language incl. DE⇄EN.
**Raw research notes:** [`archive/competitor-care-to-translate-research-2026-04-25.md`](./archive/competitor-care-to-translate-research-2026-04-25.md) — section-by-section observations (phrase library, Live Translate, UX, privacy posture, gaps) that informed this synthesis. Raw audio/frames/models stay in local-only `competitor_research/` (gitignored).

### 1. What the product actually is

Two products in one app:

1. **Phrase Library** (the core, the moat) — thousands of pre-built, medically-verified phrases organized into lists by care scenario. Staff taps a phrase, patient hears it in their language + sees the text. Patient replies by tapping **Yes / No / I don't know** buttons. No AI in the loop — just a big database of human-translated phrases. Works offline.

2. **Live Translate** (AI real-time, marked **PREMIUM**) — speak freely into a mic, get a translation of the other side's speech back. Think Google Translate but inside a medical wrapper.

Plus a third, smaller thing:
3. **Dictation (BETA)** — one-way: you speak, text appears for the other person to read.

The Phrase Library is what they've spent years building. Live Translate looks grafted on top to cover cases the library doesn't.

### 2. Who they sell to

From the website:
- **800,000+ healthcare professionals** use it
- **800+ organizations** (hospitals, clinics, health systems)
- Also sold to individual care professionals and care recipients
- Nonprofit arm

The account in the videos was labeled **"Preview Account — Elderly Care"** — they segment accounts by care context. So there's presumably "Hospital", "Pediatric", etc. Elderly Care has its own curated list set.

Company is Swedish (+46 phone, Nordic customer base). App version seen: **7.3.0** — mature product, not a startup.

### 3. The phrase library, in detail

This is the thing to understand deeply — it's their moat.

**Elderly Care has 21 areas:**
App info · Interpreter info · About payment · Social background · Presentation · Current situation · Daily care · Medicines · Symptoms · Medical background · Nurse examination · Examination · Mental care · Identify needs · Food and drink · General info and advice · Admin · Transport · Vaccination checklist · Physiotherapy · Feelings

Plus Word Lists (Diagnosis, Medications, The body, Support aids) and themed packs (Registration, Reception desk, Pain, Palliative care: Feelings, Treatment diary, Women with hemophilia, Patient Feedback).

**Scale of the library:**
- Symptoms: **234 phrases**
- Medications: **175 phrases**
- Diagnosis and information: **150 phrases**
- Background: **111 phrases**
- Pain: **19 phrases**
- Treatment diary: **14 phrases**

**Example phrases seen (DE target):**
- "Do you feel cold?" → "Frieren Sie?"
- "Please lie down." → "Bitte legen Sie sich hin."
- "Do you need something for the pain?" → "Brauchen Sie etwas gegen die Schmerzen?"
- "You need to eat something." → "Sie müssen etwas essen."
- "Do not remove this." → "Entfernen Sie dies nicht."
- "Show me where, please." → "Zeigen Sie mir bitte, wo?"
- Palliative feelings: "How do you feel about the thought of dying?" with tappable emotion replies (Sad, Worried, Happy, Afraid, Stressed, Hopeless, Uncertain, Defeated, Lonely, Calm, Satisfied, Safe, Content).
- Treatment diary (hemophilia): "When filling in the paper treatment diary, remove the sticker from the vial and attach it to the page of the diary."

The phrases are **specific enough** that they cover real edge cases caregivers hit. That's the craft — not just "hello", but "remove the sticker from the ampoule."

**How replies work:** phrases expand into a reply panel with pre-translated response options. Typical set: **Yes / No / I don't know**. Feelings-style lists show ~13 emotion chips. Instruction text says *"Let the person press an option to reply."*

**Content cadence (from "What's new"):**
- 6 Apr: Word list — Support aids (staff + care recipient)
- 30 Mar: Women with hemophilia (staff)
- 23 Mar: 8 new phrases
- 2 Feb: 6 new phrases (staff + care recipient)
- 26 Jan: Patient Feedback list

So they ship new phrase content roughly **every 2–3 weeks**. This is a content operation, not just software.

**Business model tell:** One of the condition packs — **"Hemophilia clinic"** — is marked **"Sponsored by [logo]"**. They monetize not just via SaaS licences but by letting pharma/clinics sponsor condition-specific phrase packs. Worth noting as a possible revenue angle for Kaya down the line.

### 4. The Live Translate feature (AI real-time)

**Flow:** pick source lang + target lang → tap mic → "Speak now" → output appears in two panes (source text + translated text), each with a play-audio button, an edit pencil, and a keyboard icon. You can swap the mic to the other side for bidirectional conversation.

**Time-limited sessions.** Every screen in the recordings shows a countdown timer at the top ("Time left: 7:47" → "Time left: 1:37"). Likely a 10-minute free/demo session. Friction point.

**Language picker:** 130+ languages per their marketing, **52 human-verified**, 16 dialects. Searchable. Has a fallback: *"Can't find the language you are looking for? Request a language."*

#### Quality — what the audio actually showed

Three translations verified from the recorded audio:

| Source (EN)                                    | Target         | Output                                            | Verdict |
|------------------------------------------------|----------------|---------------------------------------------------|---------|
| "Yeah. OK. This is a check. OK."               | Spanish (ES)   | "Sí. Vale. Esto es un cheque. Vale."              | ❌ Wrong. "Cheque" = a financial check / bank cheque in Spanish. Medical "check" should be "chequeo" or "revisión". The translation is literal and loses the medical context. |
| "Hey, the patient needs to be attended right now." | German         | "Hey, der Patient muss sofort betreut werden."     | ✅ Decent. Natural German. |
| "uh this is a check uh to..." (dictation)      | — (EN display) | "uh this is a check uh to"                         | ❌ Didn't clean fillers. Left "uh"s in. |

**Takeaway:** Live Translate is **a general-purpose translation engine with no medical-domain smarts**. It translates words, not clinical intent. For Kaya, this is the opening — a translation model actually fine-tuned on caregiver/clinical German would beat this directly.

### 5. UX observations

**Good:**
- Big blue phrase tiles with icons — scannable.
- Search bar inside every list.
- Two-language selectors always visible (source + target).
- "Recently used" list on home — speeds up repeat workflows.
- "Get started" / "Ready-made lists for you" / "All content" / "Spotlight" discovery buckets on the home screen.
- Accessibility: audio speed slider (0.9×–1×), text size slider.
- Privacy settings are prominent: enable/disable translation history, delete on log out, "Show translations in both languages."

**Weak / where friction shows up:**
- **Cognitive load.** Symptoms list has 234 phrases — finding the right one in the moment, while a patient is in front of you, is a lot. Search helps but you need to know the keyword.
- **Reply richness is thin.** Most replies are Yes / No / I don't know. For anything nuanced (pain description, symptom onset, history), the patient can't actually *speak* unless you switch into Live Translate — which is premium and time-capped.
- **No voice reply path in the free tier.** Patient can only tap. In caregiving, patients often can't tap (bedridden, cognitive impairment, hands occupied).
- **Two products, two mental models.** You either stay in the Phrase Library (reliable, but restricted) or switch to Live Translate (free-form, but general-purpose AI with errors and a 10-min timer). The handoff between them isn't smooth.
- **Web UI is a ported mobile app.** Dense on a laptop screen, tap targets not optimized for mouse/keyboard. Looks like a webview wrapper, not a native web app.
- **Session timer.** Aggressive 10-min countdown while you're in a conversation is a bad feel.
- **Dictation is still BETA** — not a differentiator yet, but shows they're investing in patient-voice-capture.

### 6. Privacy & data posture

Strong, prominent claims (both on site and in the app):
- "We do not store any data (including audio, text, or translated text)" — for Live Translate, on their servers.
- Translation history stored **locally on device**, exportable.
- Option to wipe history on logout.
- No data sharing with third parties.
- Offline mode (phrase library works without connectivity).

**No explicit mention of:** CE Mark / FDA / Medical Device certification, specific GDPR compliance certification (SOC 2, ISO 27001). They have a "Trust Center" and a "Live Translate transparency note" — worth pulling separately if competing for the same buyers.

### 7. What this means for Kaya — gaps and angles

Areas where they're ahead and Kaya would have to either match, partner, or route around:
- **Massive verified phrase library.** Years of content work, roughly 1,500+ phrases in Elderly Care alone. Hard to replicate from scratch; consider an LLM-seeded library that's then reviewed, vs. starting blank.
- **Organizational distribution.** 800+ orgs, mostly Nordic. They own the nurse/hospital channel there.
- **Content flywheel.** Regular phrase drops, condition-specific packs, sponsored packs.

Areas where they're weak — **Kaya's openings**:
1. **Medical-context translation.** Their Live Translate is a general engine. A model that knows "check" in a clinical context means "Untersuchung" / "chequeo" — not "Scheck" / "cheque" — is a real win. Especially for DE, where you can fine-tune on caregiver corpora.
2. **Voice-in on both sides.** Their patient can only tap. If Kaya lets the patient *speak* freely and transcribes/translates that back to the caregiver — with medical-context smarts — it closes the biggest UX gap.
3. **Conversation memory.** Their model is phrase-at-a-time. A conversation-aware model (remembers what was just said, uses that as context) would feel qualitatively different.
4. **No session timer.** They've trained users to feel time pressure. Don't copy that.
5. **Caregiver-first, not hospital-first.** Their segmentation (Elderly Care, Hospital, Pediatric, etc.) is B2B. A caregiver-first product that works for home-care and informal caregivers — not just nurses in uniform — is underserved in their UX.
6. **Cleaner web experience.** Their web is a mobile webview. A genuinely desktop-native translation surface (for shift handovers, documentation, tele-visits) is a wedge.
7. **Caregiver-patient trust primitives.** "I'm going to check your bandage" + visible pictogram + patient can react in voice + you see a cleaned-up transcript you can paste into notes — none of this chain exists in Care to Translate today.

### 8. Open questions (worth a follow-up session)

- **Pricing** — not visible in videos or the public page. Needs a demo-request or a scrape of their enterprise page.
- **Mobile app UX** — the videos are all of the web app. The iOS/Android experience may differ (e.g., patient-facing screens, offline sync).
- **Admin portal** (seen in Settings) — what does the org-admin surface look like? User management, custom phrase lists, analytics?
- **"Your lists" / custom content** — looks like staff can build their own phrase lists. Worth exploring depth.
- **"Interpreters" button** on home — they integrate with human interpreter services. Worth understanding the commercial model.
- **Certifications** (CE/FDA/GDPR DPA) — ask their sales team or pull from Trust Center.

### Appendix — raw material locations

```
~/competitor_research/
├── audio/IMG_91{22..28}.wav      # extracted audio from videos
├── audio/IMG_91{22..28}.txt      # whisper transcripts (DE/EN/ES)
├── frames/IMG_91{22..28}/        # ~2s-interval frame grabs for UI
└── models/ggml-small.bin         # whisper model (can delete, 465MB)
```

Original videos at `~/Downloads/IMG_912{2..8}.MOV`.

---
