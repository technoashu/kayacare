// Translation + STT engine functions. Kept in one module so both
// /api/translate (text in) and /api/voice-translate (audio in) can share
// the same cascade logic without duplicating fetch plumbing.
//
// Cascade order (text):
//   1. Gemini 2.5 Flash-Lite  → structured JSON, medical glossary, confidence 1-5
//   2. Groq Llama-3.3-70B     → structured JSON via response_format json_object
//   3. MyMemory               → community translation memory, no key, 50k words/day
//                               (email-tagged tier). Good DE↔EN, no confidence.
//   4. Helsinki-NLP (HF)      → last-resort, no confidence
//
// Dropped DeepL: free tier is a 1M-character lifetime credit, not a recurring
// quota, so it burns out after the first month of real traffic. Not worth the
// integration weight.
//
// Cascade order (voice):
//   1. Gemini multimodal      → one-shot transcribe+translate in a single call
//   2. Groq Whisper-large-v3-turbo → transcribe, then run text cascade above
//
// Each engine returns / throws consistently:
//   - success → { translation, confidence, reasoning, medical_terms, source }
//               (confidence is null for engines that don't produce one)
//   - failure → throws Error with .fallback === true if the caller should
//               try the next engine (rate-limit / outage), or .fallback
//               unset / false if it's a real error the caller should surface.

import { buildSystemPrompt } from './translate-prompt.js';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GROQ_API_KEY   = process.env.GROQ_API_KEY;
const HF_API_KEY     = process.env.HF_API_KEY;

// MyMemory has no API key. Passing an email raises the anonymous quota from
// 5,000 to 50,000 words/day. The email is a tag, not an account.
const MYMEMORY_EMAIL = 'hello@kayacare.app';

const GEMINI_MODEL        = 'gemini-2.5-flash-lite';
const GROQ_CHAT_MODEL     = 'llama-3.3-70b-versatile';
const GROQ_WHISPER_MODEL  = 'whisper-large-v3-turbo';

// Treat these HTTP statuses as "engine unavailable, try the next one".
const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);

function fallbackError(name, status, body) {
  return Object.assign(new Error(`${name}_unavailable`), {
    status, body, fallback: true,
  });
}

// ---------------------------------------------------------------------------
// TEXT TRANSLATION ENGINES
// ---------------------------------------------------------------------------

export async function translateViaGemini({ text, from, to }) {
  if (!GEMINI_API_KEY) throw fallbackError('gemini_not_configured', 0, '');

  const userPrompt =
    `Translate from ${from === 'auto' ? 'the source language you detect' : from.toUpperCase()} ` +
    `to ${to.toUpperCase()}. Source text:\n\n${text}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildSystemPrompt() }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generation_config: {
          temperature: 0.2,
          response_mime_type: 'application/json',
          response_schema: {
            type: 'OBJECT',
            properties: {
              translation:   { type: 'STRING' },
              confidence:    { type: 'INTEGER' },
              reasoning:     { type: 'STRING' },
              medical_terms: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['translation', 'confidence', 'reasoning', 'medical_terms'],
          },
        },
      }),
    }
  );

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('gemini', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`gemini_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw fallbackError('gemini_empty', 200, '');

  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw fallbackError('gemini_unparseable', 200, raw.slice(0, 200)); }

  return { ...parsed, source: 'gemini' };
}

export async function translateViaGroq({ text, from, to }) {
  if (!GROQ_API_KEY) throw fallbackError('groq_not_configured', 0, '');

  const userPrompt =
    `Translate from ${from === 'auto' ? 'the source language you detect' : from.toUpperCase()} ` +
    `to ${to.toUpperCase()}. Source text:\n\n${text}\n\n` +
    `Return ONLY a JSON object with keys: translation (string), confidence (integer 1-5), ` +
    `reasoning (string), medical_terms (array of strings).`;

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: GROQ_CHAT_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user',   content: userPrompt },
      ],
    }),
  });

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('groq', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`groq_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) throw fallbackError('groq_empty', 200, '');

  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw fallbackError('groq_unparseable', 200, raw.slice(0, 200)); }

  return {
    translation:   parsed.translation   || '',
    confidence:    Number.isInteger(parsed.confidence) ? parsed.confidence : null,
    reasoning:     parsed.reasoning     || 'Translated via Groq Llama 3.3 70B.',
    medical_terms: Array.isArray(parsed.medical_terms) ? parsed.medical_terms : [],
    source: 'groq',
  };
}

export async function translateViaMyMemory({ text, from, to }) {
  // MyMemory doesn't support 'auto' detect. Since Kaya only translates
  // between DE and EN, the source is deterministically "the other one".
  const srcLang = from === 'auto' ? (to === 'en' ? 'de' : 'en') : from;

  const params = new URLSearchParams();
  params.set('q', text);
  params.set('langpair', `${srcLang}|${to}`);
  params.set('de', MYMEMORY_EMAIL); // raises quota 5k → 50k words/day

  const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`);

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('mymemory', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`mymemory_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();

  // MyMemory surfaces quota exhaustion inside the 200 body, not as an HTTP
  // status. Treat it as a fallback signal so Helsinki still gets a turn.
  if (data?.quotaFinished === true) {
    throw fallbackError('mymemory_quota', 429, 'daily quota exhausted');
  }
  // responseStatus can be 200 (ok), 403 (language pair not supported), or 429.
  const status = Number(data?.responseStatus);
  if (status === 429 || status === 503) {
    throw fallbackError('mymemory', status, data?.responseDetails || '');
  }

  const translation = data?.responseData?.translatedText || '';
  if (!translation) throw fallbackError('mymemory_empty', 200, '');

  return {
    translation,
    confidence: null,
    reasoning: 'Translated via MyMemory (fallback, community translation memory). No confidence score — verify before acting on anything critical.',
    medical_terms: [],
    source: 'mymemory',
  };
}

export async function translateViaHelsinki({ text, from, to }) {
  if (!HF_API_KEY) throw fallbackError('helsinki_not_configured', 0, '');
  const pair = (from === 'en' && to === 'de') ? 'en-de' : 'de-en';
  const modelId = `Helsinki-NLP/opus-mt-${pair}`;

  const res = await fetch(`https://router.huggingface.co/hf-inference/models/${modelId}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${HF_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ inputs: text, options: { wait_for_model: true } }),
  });

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('helsinki', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`helsinki_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const translation = Array.isArray(data) && data[0]?.translation_text
    ? data[0].translation_text
    : (data?.translation_text || '');
  if (!translation) throw fallbackError('helsinki_empty', 200, '');

  return {
    translation,
    confidence: null,
    reasoning: 'Translated via Helsinki-NLP (last-resort fallback). No confidence score available — verify before acting.',
    medical_terms: [],
    source: 'helsinki',
  };
}

// ---------------------------------------------------------------------------
// PRACTICE SCORING — compare a learner's guess to a reference meaning.
// Returns { score 0-100, verdict, got, missed, tip_extra }.
// ---------------------------------------------------------------------------

const SCORING_SYSTEM_PROMPT = `You are a tutor for migrant caregivers learning German in a medical/eldercare context. A learner heard a German phrase and wrote what they think it means in English. You are given the reference meaning AND the learner's guess.

Score how close the learner's guess is to the reference MEANING (not wording). Be generous on wording, STRICT on missed concrete facts. In care, a missed patient name or a missed time is a clinical risk — not a minor stylistic detail.

CONCRETE FACTS that count toward downgrade when missed or wrong:
- Patient identifiers (e.g. "Mr Schmidt", "Frau Müller", "the patient in 207")
- Times / timestamps (e.g. "this morning", "since Tuesday", "an hour ago", "before breakfast")
- Body parts and laterality (e.g. "right hip", "left side", "lower back")
- Dosages and quantities (e.g. "two pills", "100mg", "30ml")
- Severity / qualifiers on symptoms (e.g. "HIGH fever" vs just "fever", "sudden onset" vs just "onset")
- Specific conditions vs generic ones (e.g. "Dekubitus on the heel" vs just "sore", "Atemnot" vs just "breathing problem")
- Action specifics (e.g. "call the doctor IMMEDIATELY" vs just "call the doctor", "after meals" vs just "take pill")

Scoring rubric (0-100):
- 90-100: captures FULL meaning AND every concrete fact. Minor paraphrasing OK.
- 70-89: captures the main idea but missed exactly ONE concrete fact (e.g. wrote "the patient fell" when the reference was "Mr Schmidt fell" — missed the name; wrote "fever" when reference was "high fever" — missed the qualifier).
- 50-69: missed TWO concrete facts, OR got the gist but lost clinical specificity (e.g. wrote "the patient fell" when the reference was "Mr Schmidt fell this morning" — missed both name AND time).
- 20-49: got something related but lost the actual clinical point (e.g. wrote "patient is unwell" when reference was "Mr Schmidt has chest pain since 6am").
- 0-19: completely wrong, unrelated, or blank.

verdict: one of "correct" (90+), "close" (70-89), "partial" (40-69), "wrong" (<40).
got: 1-2 bullet points of what they got right (empty array if nothing).
missed: 1-2 bullet points of what concrete facts they missed (be specific — name the missed fact). Empty array only if they nailed everything.
tip_extra: one short sentence of practical advice, or empty string.`;

export async function scoreViaGemini({ referenceEn, learnerGuess }) {
  if (!GEMINI_API_KEY) throw fallbackError('gemini_score_not_configured', 0, '');

  const userPrompt =
    `Reference meaning: "${referenceEn}"\n` +
    `Learner's guess: "${learnerGuess}"\n\n` +
    `Score the learner's comprehension.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SCORING_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generation_config: {
          temperature: 0.2,
          response_mime_type: 'application/json',
          response_schema: {
            type: 'OBJECT',
            properties: {
              score:     { type: 'INTEGER' },
              verdict:   { type: 'STRING' },
              got:       { type: 'ARRAY', items: { type: 'STRING' } },
              missed:    { type: 'ARRAY', items: { type: 'STRING' } },
              tip_extra: { type: 'STRING' },
            },
            required: ['score', 'verdict', 'got', 'missed', 'tip_extra'],
          },
        },
      }),
    }
  );

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('gemini_score', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`gemini_score_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw fallbackError('gemini_score_empty', 200, '');
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw fallbackError('gemini_score_unparseable', 200, raw.slice(0, 200)); }
  return { ...parsed, source: 'gemini' };
}

export async function scoreViaGroq({ referenceEn, learnerGuess }) {
  if (!GROQ_API_KEY) throw fallbackError('groq_score_not_configured', 0, '');

  const userPrompt =
    `Reference meaning: "${referenceEn}"\n` +
    `Learner's guess: "${learnerGuess}"\n\n` +
    `Score the learner's comprehension. Return ONLY a JSON object with keys: ` +
    `score (integer 0-100), verdict (string), got (array of strings), ` +
    `missed (array of strings), tip_extra (string).`;

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: GROQ_CHAT_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SCORING_SYSTEM_PROMPT },
        { role: 'user',   content: userPrompt },
      ],
    }),
  });

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('groq_score', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`groq_score_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) throw fallbackError('groq_score_empty', 200, '');
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw fallbackError('groq_score_unparseable', 200, raw.slice(0, 200)); }
  return {
    score:     Number.isInteger(parsed.score) ? parsed.score : 0,
    verdict:   parsed.verdict || 'partial',
    got:       Array.isArray(parsed.got) ? parsed.got : [],
    missed:    Array.isArray(parsed.missed) ? parsed.missed : [],
    tip_extra: parsed.tip_extra || '',
    source:    'groq',
  };
}

export async function cascadeScore({ referenceEn, learnerGuess }) {
  const engines = [scoreViaGemini, scoreViaGroq];
  const attempts = [];
  let lastErr;
  for (const engine of engines) {
    try {
      const result = await engine({ referenceEn, learnerGuess });
      return { ...result, attempts };
    } catch (err) {
      attempts.push({ engine: engine.name, error: err.message, status: err.status });
      if (!err.fallback) throw Object.assign(err, { attempts });
      console.warn(`cascadeScore: ${engine.name} unavailable (${err.message}), trying next`);
      lastErr = err;
    }
  }
  throw Object.assign(lastErr || new Error('all_score_engines_failed'), { attempts });
}

// ---------------------------------------------------------------------------
// CASCADE ORCHESTRATION (text)
// ---------------------------------------------------------------------------

// Try each engine in order. If an engine throws with .fallback === true,
// log the reason and try the next one. Any non-fallback error is surfaced.
// If every engine fails, the last error is thrown.
export async function cascadeText({ text, from, to }) {
  const engines = [
    translateViaGemini,
    translateViaGroq,
    translateViaMyMemory,
    translateViaHelsinki,
  ];

  const attempts = [];
  let lastErr;
  for (const engine of engines) {
    try {
      const result = await engine({ text, from, to });
      return { ...result, attempts };
    } catch (err) {
      attempts.push({ engine: engine.name, error: err.message, status: err.status });
      if (!err.fallback) {
        // Real error (bad request, auth failure, etc.) — don't waste quota on the rest.
        throw Object.assign(err, { attempts });
      }
      console.warn(`cascadeText: ${engine.name} unavailable (${err.message}), trying next`);
      lastErr = err;
    }
  }
  throw Object.assign(lastErr || new Error('all_engines_failed'), { attempts });
}

// ---------------------------------------------------------------------------
// VOICE: Gemini one-shot (transcribe + translate in a single call)
// ---------------------------------------------------------------------------

export async function voiceViaGemini({ audioBytes, mimeType, from, to }) {
  if (!GEMINI_API_KEY) throw fallbackError('gemini_not_configured', 0, '');

  const base64 = bytesToBase64(audioBytes);
  const fromHint = from === 'auto'
    ? 'the language you hear (auto-detect between German and English)'
    : (from === 'de' ? 'German' : 'English');
  const userPrompt =
    `An audio clip is attached. ` +
    `Transcribe what is said in ${fromHint}. Then translate the transcription to ${to === 'de' ? 'German' : 'English'}. ` +
    `If the audio contains no discernible speech, return an empty transcription and confidence 1.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildSystemPrompt() }] },
        contents: [{
          role: 'user',
          parts: [
            { text: userPrompt },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        }],
        generation_config: {
          temperature: 0.2,
          response_mime_type: 'application/json',
          response_schema: {
            type: 'OBJECT',
            properties: {
              transcription: { type: 'STRING' },
              translation:   { type: 'STRING' },
              confidence:    { type: 'INTEGER' },
              reasoning:     { type: 'STRING' },
              medical_terms: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['transcription', 'translation', 'confidence', 'reasoning', 'medical_terms'],
          },
        },
      }),
    }
  );

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('gemini_voice', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`gemini_voice_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw fallbackError('gemini_voice_empty', 200, '');

  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw fallbackError('gemini_voice_unparseable', 200, raw.slice(0, 200)); }

  return { ...parsed, source: 'gemini' };
}

// ---------------------------------------------------------------------------
// VOICE: Groq Whisper-large-v3-turbo (STT only). Accepts webm/mp4 directly.
// ---------------------------------------------------------------------------

export async function transcribeViaGroq({ audioBytes, mimeType }) {
  if (!GROQ_API_KEY) throw fallbackError('groq_not_configured', 0, '');

  // Whisper endpoint infers format from filename extension, not mime type.
  const ext = mimeExtension(mimeType);
  const form = new FormData();
  form.append('file', new Blob([audioBytes], { type: mimeType }), `audio.${ext}`);
  form.append('model', GROQ_WHISPER_MODEL);
  form.append('response_format', 'json');
  // 'language' parameter accepts ISO-639-1. Leaving it unset allows
  // auto-detect across DE/EN, which is what we want for 'auto'.

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` },
    body: form,
  });

  if (TRANSIENT.has(res.status)) {
    throw fallbackError('groq_whisper', res.status, await res.text().catch(() => ''));
  }
  if (!res.ok) {
    throw Object.assign(new Error(`groq_whisper_${res.status}`), {
      status: res.status, body: await res.text().catch(() => ''),
    });
  }

  const data = await res.json();
  const text = (data?.text ?? '').trim();
  if (!text) throw fallbackError('groq_whisper_empty', 200, '');
  return text;
}

// ---------------------------------------------------------------------------
// VOICE CASCADE
// ---------------------------------------------------------------------------

// Try Gemini one-shot first (cheapest, fastest, best quality when available).
// On fallback: transcribe via Groq Whisper, then run the text cascade so the
// translation step itself has three more engines to fall through.
export async function cascadeVoice({ audioBytes, mimeType, from, to }) {
  const attempts = [];

  try {
    const result = await voiceViaGemini({ audioBytes, mimeType, from, to });
    return { ...result, attempts };
  } catch (err) {
    attempts.push({ engine: 'voiceViaGemini', error: err.message, status: err.status });
    if (!err.fallback) throw Object.assign(err, { attempts });
    console.warn(`cascadeVoice: Gemini voice unavailable (${err.message}), trying Groq Whisper + text cascade`);
  }

  // Two-step fallback: Groq Whisper → text cascade.
  let transcription;
  try {
    transcription = await transcribeViaGroq({ audioBytes, mimeType });
  } catch (err) {
    attempts.push({ engine: 'transcribeViaGroq', error: err.message, status: err.status });
    throw Object.assign(err, { attempts });
  }
  attempts.push({ engine: 'transcribeViaGroq', ok: true });

  try {
    const translated = await cascadeText({ text: transcription, from, to });
    // cascadeText carries its own sub-attempts array.
    return {
      transcription,
      translation:   translated.translation,
      confidence:    translated.confidence,
      reasoning:     `Transcribed via Groq Whisper-large-v3-turbo, ${translated.reasoning?.charAt(0).toLowerCase()}${translated.reasoning?.slice(1) || ''}`,
      medical_terms: translated.medical_terms || [],
      source:        `groq-whisper+${translated.source}`,
      attempts:      [...attempts, ...(translated.attempts || [])],
    };
  } catch (err) {
    throw Object.assign(err, { attempts: [...attempts, ...(err.attempts || [])] });
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mimeExtension(mime) {
  // Gemini and Groq Whisper both accept a wide set of audio formats, but
  // Groq infers format from the filename, so we need a sensible extension.
  if (mime.includes('webm'))  return 'webm';
  if (mime.includes('mp4'))   return 'm4a';
  if (mime.includes('mpeg'))  return 'mp3';
  if (mime.includes('wav'))   return 'wav';
  if (mime.includes('ogg'))   return 'ogg';
  if (mime.includes('flac'))  return 'flac';
  return 'webm';
}

// Chunked base64 encode — large audio would blow the JS stack with a single apply().
function bytesToBase64(bytes) {
  const CHUNK = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
  }
  return btoa(parts.join(''));
}
