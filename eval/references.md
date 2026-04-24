# external references for kaya quality testing

Index of external resources used to stress-test the translation pipeline and seed gold-standard entries. Adding a row here is cheap — extraction happens later, on demand.

## format

Each row: `source | type | link | date added | status | what's useful`

- **status**: `indexed` (row only), `extracted` (transcript in `/eval/corpora/`), `tested` (phrases run through pipeline), `promoted` (phrases landed in `gold-standard.tsv`)

## resources

| source | type | link | added | status | what's useful |
|---|---|---|---|---|---|
| Rohit Batra — specific short | YouTube short | https://www.youtube.com/shorts/BWF5NnN8XSc | 2026-04-24 | indexed | shared by Ashish in earlier session; context suggests German-learning or eldercare relevance — needs verification when extracted |
| Rohit Batra — channel (shorts tab) | YouTube channel | https://www.youtube.com/@rohitbatrateach/shorts | 2026-04-24 | indexed | curation pool. Extract only shorts where (a) a medical term appears, (b) a German-English translation pair appears, or (c) eldercare context is relevant. Skip everything else. |

## how to add a new row

Paste the link, type, one-line note. That's it. Extraction + testing happens in a separate pass when we're actively mining this source.

## next actions

- Extraction pipeline for YouTube: `WebFetch` doesn't reliably return captions. Need to use `yt-dlp --write-auto-sub`, the YouTube Transcript API, or manual download. Set up once, reusable.
