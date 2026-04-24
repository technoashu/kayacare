// Vercel Edge Function — Kaya one-shot voice translation.
// Accepts raw audio bytes (webm, mp4, ogg, wav, flac, mp3).
// Thin orchestrator: delegates to the voice cascade in _lib/engines.js.
//
// Cascade:
//   1. Gemini multimodal (one-shot transcribe+translate)
//   2. Groq Whisper-large-v3-turbo (STT) → text cascade (Gemini→Groq→DeepL→Helsinki)
//
// So in the worst case we have five engine combinations before we give up.

import { cascadeVoice } from './_lib/engines.js';
import { markFirstUse, trackVoiceMinutes } from './_lib/mark-first-use.js';

export const config = { runtime: 'edge' };

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB — keeps request JSON under Vercel limits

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
  if (audio.byteLength > MAX_BYTES)      return json(413, { error: 'audio_too_large', max_mb: 20 });

  const url  = new URL(req.url);
  const from = ['de', 'en', 'auto'].includes(url.searchParams.get('from')) ? url.searchParams.get('from') : 'auto';
  const to   = ['de', 'en'].includes(url.searchParams.get('to'))           ? url.searchParams.get('to')   : 'en';
  const durationSec = Number(url.searchParams.get('duration_sec')) || 0;

  try {
    const result = await cascadeVoice({
      audioBytes: new Uint8Array(audio),
      mimeType: contentType,
      from,
      to,
    });
    // Post-translation hooks (fire-and-forget, non-blocking)
    const authHeader = req.headers.get('authorization');
    markFirstUse(authHeader, 'translation').catch(() => {});
    trackVoiceMinutes(authHeader, durationSec).catch(() => {});
    return json(200, { ok: true, ...result });
  } catch (err) {
    console.error('voice-translate: all engines failed', err.message, err.attempts);
    return json(503, {
      error: 'all_engines_failed',
      last_error: err.message,
      attempts: err.attempts || [],
    });
  }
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
