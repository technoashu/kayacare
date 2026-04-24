// Vercel Edge Function — transcription-only endpoint.
// Used by Practice Mode: the learner taps "Speak" to say their English guess,
// and we just need the text (no translation). Routes through Groq Whisper
// because it's fastest and accepts webm/mp4 directly (HF Whisper doesn't).
//
// If Groq is down we could fall back to Gemini multimodal with a "transcribe
// only" prompt — for now we surface the Groq failure and the UI falls back
// to typed input, which is fine.

import { transcribeViaGroq } from './_lib/engines.js';

export const config = { runtime: 'edge' };

const MAX_BYTES = 25 * 1024 * 1024;

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const contentType = (req.headers.get('content-type') || 'audio/webm').split(';')[0].trim();
  if (!contentType.startsWith('audio/')) {
    return json(400, { error: 'content_type_must_be_audio', got: contentType });
  }

  let audio;
  try { audio = await req.arrayBuffer(); }
  catch { return json(400, { error: 'invalid_body' }); }
  if (!audio || audio.byteLength === 0) return json(400, { error: 'empty_audio' });
  if (audio.byteLength > MAX_BYTES)      return json(413, { error: 'audio_too_large', max_mb: 25 });

  try {
    const text = await transcribeViaGroq({
      audioBytes: new Uint8Array(audio),
      mimeType: contentType,
    });
    return json(200, { ok: true, text });
  } catch (err) {
    console.error('transcribe: groq failed', err.message, err.status);
    return json(502, { error: 'transcribe_failed', detail: err.message });
  }
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    },
  });
}
function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400',
    },
  });
}
