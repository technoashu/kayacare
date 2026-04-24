# eval/ — kaya's quality test ground

Everything in this folder is for **measuring and improving translation quality**. None of it is loaded by the production app. No runtime performance cost.

## what lives here

- **`references.md`** — lightweight index of external resources (YouTube, articles, podcasts) that inspire tests, seed gold-standard entries, or give us real-world eldercare language to stress-test the pipeline against. Adding a row is cheap (30 seconds). It's a pointer, not the content.
- **`corpora/`** — extracted transcripts and notes from the sources in `references.md`. One file per source. Committed so batch eval is deterministic.
- **`gold-standard.tsv`** (planned) — human-verified DE↔EN pairs used for regression testing. Format: `category | de_phrase | en_accepted | notes | source`. Populated by a native German eldercare reviewer.
- **`run.js`** (planned) — batch eval script. Runs the current pipeline against `gold-standard.tsv`, outputs a quality score. Called before and after every glossary/prompt change — ship only if score improves.

## the workflow when a new reference comes in

1. Add a row to `references.md` with the link + a one-line "what's useful here" note. Done for now.
2. When ready to mine it: extract transcript → `corpora/{source-name}.txt`. For YouTube, this needs a transcript tool (`yt-dlp`, YouTube Transcript API, or manual caption download — `WebFetch` on a YouTube URL doesn't reliably return captions).
3. Stress-test: pick 20–30 phrases from the corpus, run them through `/api/voice-translate.js` (or the primary Gemini call), log outputs. Note failures.
4. Promote: the best failure cases become new rows in `gold-standard.tsv` — the native reviewer supplies the "accepted" translation.
5. Fine-tune loop (per `PIPELINE.md`) ingests these failures, updates glossary/prompt, regression-tested against the full gold standard, shipped.

## vocabulary — important distinction

- **Training data:** used to modify model weights. **We are not doing this.** Our fine-tune loop updates glossary + prompts only, not model parameters.
- **Evaluation data** (this folder): used to measure output quality. Does not modify anything automatically.
- **Reference data** (this folder): inspiration for new gold-standard entries + prompt edits.

If we ever decide to train a model (V3+), we'll create a separate `/training/` folder with different data-handling rules (bigger privacy/consent footprint, different storage).

## storage / repo size

Text transcripts are small — ~100 sources ≈ 3MB of text. Fine at POC scale. If this grows significantly (hundreds of sources, or we start committing audio files), move large binaries to Git LFS or external storage.
