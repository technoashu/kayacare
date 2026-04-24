// Vercel Edge Function — Kaya text-to-speech proxy.
// POST /api/tts with JSON body { text, lang? }
//
// Provider chain (stop at first success):
//   1. Sarvam  — burn founder credits first; handles Indian-English and Indic
//   2. ElevenLabs — higher-quality English fallback when Sarvam is down / rate-limited
//   3. (client) Web Speech API — last-resort fallback, triggered by 503 here
//
// Why both and not one: Sarvam's Meera voice is native Indian-English (matches
// our caregiver audience) and handles every Indic output language we plan to
// ship. ElevenLabs's English sounds slightly more polished and is a safety net
// when Sarvam rate-limits or returns a degraded response. Any key missing →
// that provider is skipped; all keys missing → 503.

export const config = { runtime: 'edge' };

const SARVAM_API_KEY     = process.env.SARVAM_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;

// Sarvam defaults. "anushka" is Sarvam's flagship female voice — warm,
// clear, fits the caregiver audience. Other good options: manisha (female
// warm), priya (female professional), vidya (female mature). Male: rahul,
// amit, rohan. Full list lives at docs.sarvam.ai.
const SARVAM_SPEAKER = 'anushka';
const SARVAM_MODEL   = 'bulbul:v2';
const SARVAM_LANG_MAP = {
  en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN',
  kn: 'kn-IN', bn: 'bn-IN', mr: 'mr-IN', gu: 'gu-IN', pa: 'pa-IN', or: 'od-IN',
};

// ElevenLabs defaults — "Rachel" voice, Flash v2.5 (low latency, multi-lingual).
const ELEVENLABS_VOICE_ID = '21m00Tcm4TlvDq8ikWAM';
const ELEVENLABS_MODEL    = 'eleven_flash_v2_5';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST')    return json(405, { error: 'method_not_allowed' });

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1500) : '';
  if (!text) return json(400, { error: 'empty_text' });
  const langKey = typeof body.lang === 'string' ? body.lang.trim().toLowerCase() : 'en';

  // ── 1. Sarvam ────────────────────────────────────────────────
  if (SARVAM_API_KEY) {
    const out = await trySarvam(text, langKey);
    if (out) return audioResponse(out.bytes, out.contentType);
  }

  // ── 2. ElevenLabs ────────────────────────────────────────────
  if (ELEVENLABS_API_KEY) {
    const out = await tryElevenLabs(text);
    if (out) return audioResponse(out.bytes, out.contentType);
  }

  // ── 3. Both missing or both failed — tell client to fall back ─
  return json(503, { error: 'tts_not_configured' });
}

async function trySarvam(text, langKey) {
  const targetLang = SARVAM_LANG_MAP[langKey] || SARVAM_LANG_MAP.en;
  try {
    const res = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'api-subscription-key': SARVAM_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        inputs: [text],
        target_language_code: targetLang,
        speaker: SARVAM_SPEAKER,
        model:   SARVAM_MODEL,
        pitch: 0, pace: 1.0, loudness: 1.0,
        enable_preprocessing: true,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.warn('sarvam tts failed', res.status, detail.slice(0, 200));
      return null;
    }
    const payload = await res.json().catch(() => null);
    const b64 = Array.isArray(payload?.audios) ? payload.audios[0] : null;
    if (typeof b64 !== 'string' || !b64) return null;
    return { bytes: base64ToUint8(b64), contentType: 'audio/wav' };
  } catch (err) {
    console.warn('sarvam tts threw', err?.message);
    return null;
  }
}

async function tryElevenLabs(text) {
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'content-type': 'application/json',
          'accept': 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: ELEVENLABS_MODEL,
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.75,
            style: 0.1,
            use_speaker_boost: true,
          },
        }),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.warn('elevenlabs tts failed', res.status, detail.slice(0, 200));
      return null;
    }
    const buf = await res.arrayBuffer();
    return { bytes: new Uint8Array(buf), contentType: 'audio/mpeg' };
  } catch (err) {
    console.warn('elevenlabs tts threw', err?.message);
    return null;
  }
}

function audioResponse(bytes, contentType) {
  return new Response(bytes, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization',
    },
  });
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization',
    },
  });
}
function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization',
      'access-control-max-age': '86400',
    },
  });
}
