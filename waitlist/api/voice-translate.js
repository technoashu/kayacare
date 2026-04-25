// Vercel Edge Function — Kaya one-shot voice translation.
// Accepts raw audio bytes (webm, mp4, ogg, wav, flac, mp3).
// Thin orchestrator: delegates to the voice cascade in _lib/engines.js.
//
// Cascade:
//   1. Gemini multimodal (one-shot transcribe+translate)
//   2. Groq Whisper-large-v3-turbo (STT) → text cascade (Gemini→Groq→MyMemory→Helsinki)
//
// So in the worst case we have five engine combinations before we give up.
//
// Returns event_id on the response body so the client can use it as
// parent_event_id when emitting follow-up events (thumbs/copy/play). The
// matching `translated` row is inserted server-side AFTER the response is
// sent (ctx.waitUntil — gotcha #18) so telemetry never adds latency.

import { cascadeVoice } from './_lib/engines.js';
import { markFirstUse, trackVoiceMinutes } from './_lib/mark-first-use.js';
import { emitTranslatedEvent } from './_lib/emit-translation-event.js';

export const config = { runtime: 'edge' };

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB — keeps request JSON under Vercel limits
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, ctx) {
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

  // anon_session_id — preferred from the client cookie (Slice B's landing-
  // page issuance). If absent we synthesise one server-side via WebCrypto
  // (gotcha #17 — Edge has no node:crypto). Synthetic id ensures every
  // successful translate has a parent for follow-ups; cookie path remains
  // preferred for cross-session continuity. Echoed on the response so the
  // client can carry it forward to follow-up events.
  const anonRaw = url.searchParams.get('anon_session_id');
  const providedAnon = (typeof anonRaw === 'string' && UUID_RE.test(anonRaw)) ? anonRaw : null;
  const anonSessionId = providedAnon || crypto.randomUUID();
  const anonSessionSynthetic = providedAnon === null;

  // Pre-generate event_id so we can echo on the response and link follow-ups.
  const eventId = crypto.randomUUID();
  const t0 = Date.now();
  const authHeader = req.headers.get('authorization');

  try {
    const result = await cascadeVoice({
      audioBytes: new Uint8Array(audio),
      mimeType: contentType,
      from,
      to,
    });
    const durationMs = Date.now() - t0;

    // Post-translation hooks (fire-and-forget; handed to waitUntil where available).
    const firstUsePromise = markFirstUse(authHeader, 'translation').catch(() => {});
    const minutesPromise  = trackVoiceMinutes(authHeader, durationSec).catch(() => {});

    // Use the transcription as the text-hash source — that's what the user
    // actually translated. If transcription is empty (rare) fall back to
    // an empty string; the row still lands so we know an attempt happened.
    const textForHash = (result?.transcription || '').trim();

    const translatedPromise = emitTranslatedEvent({
      eventId,
      anonSessionId,
      authHeader,
      engine: result.source,           // 'gemini' or 'groq-whisper+...'
      confidence: result.confidence,
      text: textForHash,
      from,
      to,
      durationMs,
    });

    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(firstUsePromise);
      ctx.waitUntil(minutesPromise);
      ctx.waitUntil(translatedPromise.catch((err) => {
        console.error('translated emit failed (non-fatal)', err?.message);
      }));
    } else {
      // No waitUntil — bare fire-and-forget gets killed on Edge (gotcha #18).
      // Race a 500ms cap so we don't block the response but the insert has
      // a fighting chance to land. Mirrors /api/telemetry.js ~178-183.
      const cap = new Promise((resolve) => setTimeout(resolve, 500));
      await Promise.race([
        Promise.allSettled([firstUsePromise, minutesPromise, translatedPromise]),
        cap,
      ]);
    }

    return json(200, {
      ok: true,
      event_id: eventId,
      anon_session_id: anonSessionId,
      anon_session_synthetic: anonSessionSynthetic,
      ...result,
    });
  } catch (err) {
    const durationMs = Date.now() - t0;
    console.error('voice-translate: all engines failed', err.message, err.attempts);

    // Cascade fully failed — emit translation_failed (founder decision) so
    // pipeline-health / trust-gap surfaces know an attempt happened.
    const attempts = Array.isArray(err.attempts) ? err.attempts : [];
    const lastEngine = attempts.length ? attempts[attempts.length - 1]?.source : null;
    const failedPromise = emitTranslatedEvent({
      eventId,
      anonSessionId,
      authHeader,
      engine: lastEngine,
      confidence: null,
      text: '',                        // no usable transcription on cascade-fail
      from,
      to,
      durationMs,
      eventType: 'translation_failed',
    });

    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(failedPromise.catch((e) => {
        console.error('translation_failed emit failed (non-fatal)', e?.message);
      }));
    } else {
      const cap = new Promise((resolve) => setTimeout(resolve, 500));
      await Promise.race([
        failedPromise.catch((e) => console.error('translation_failed emit failed (non-fatal)', e?.message)),
        cap,
      ]);
    }

    return json(503, {
      error: 'all_engines_failed',
      last_error: err.message,
      attempts: err.attempts || [],
      event_id: eventId,
      anon_session_id: anonSessionId,
      anon_session_synthetic: anonSessionSynthetic,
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
