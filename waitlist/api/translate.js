// Vercel Edge Function — Kaya text translation endpoint.
// Thin orchestrator: delegates to the engine cascade in _lib/engines.js.
// Cascade order: Gemini 2.5 Flash-Lite → Groq Llama 3.3 70B → MyMemory → Helsinki-NLP.
// Each engine is tried in turn when the previous one returns a rate-limit,
// quota, or availability error.
//
// Returns event_id on the response body so the client can use it as
// parent_event_id when emitting follow-up events (thumbs/copy/play) to
// /api/telemetry. The matching `translated` row is inserted server-side
// AFTER the response is sent (via ctx.waitUntil — gotcha #18) so the
// telemetry write never adds latency to the user-visible translation.

import { cascadeText } from './_lib/engines.js';
import { markFirstUse } from './_lib/mark-first-use.js';
import { emitTranslatedEvent } from './_lib/emit-translation-event.js';

export const config = { runtime: 'edge' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, ctx) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const from = ['de', 'en', 'auto'].includes(body.from) ? body.from : 'auto';
  const to   = ['de', 'en'].includes(body.to) ? body.to : 'en';

  if (!text) return json(400, { error: 'empty_text' });
  if (text.length > 2000) return json(400, { error: 'text_too_long', max: 2000 });

  // anon_session_id — preferred from the client cookie (Slice B's landing-
  // page issuance). If absent we synthesise one server-side via WebCrypto
  // (gotcha #17 — Edge has no node:crypto, only crypto.subtle / global crypto).
  // Synthetic id ensures every successful translate has a parent for
  // follow-ups; cookie path remains preferred for cross-session continuity.
  // The synthetic id is echoed on the response body so the client can carry
  // it forward to follow-up events (thumbs, copy, play).
  const providedAnon = (typeof body.anon_session_id === 'string' && UUID_RE.test(body.anon_session_id))
    ? body.anon_session_id
    : null;
  const anonSessionId = providedAnon || crypto.randomUUID();
  const anonSessionSynthetic = providedAnon === null;

  // event_id — pre-generated so we can echo on the response body. The
  // server-side `translated` insert uses the same id; that lets the
  // client emit thumbs/copy/play with parent_event_id = this id.
  const eventId = crypto.randomUUID();
  const t0 = Date.now();

  try {
    const result = await cascadeText({ text, from, to });
    const durationMs = Date.now() - t0;

    // Record first-use event for signup counting (fire-and-forget). Hand
    // it to waitUntil if available so Edge can't kill it after we return.
    const firstUsePromise = markFirstUse(req.headers.get('authorization'), 'translation')
      .catch(() => {});

    // The `translated` event itself — runs after the response (no latency).
    const translatedPromise = emitTranslatedEvent({
      eventId,
      anonSessionId,
      authHeader: req.headers.get('authorization'),
      engine: result.source,
      confidence: result.confidence,
      text,
      from,
      to,
      durationMs,
    });

    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(firstUsePromise);
      ctx.waitUntil(translatedPromise.catch((err) => {
        console.error('translated emit failed (non-fatal)', err?.message);
      }));
    } else {
      // No waitUntil (older runtime / mock). Bare fire-and-forget gets
      // killed before resolving on Edge — gotcha #18. Race the side-effect
      // against a 500ms cap so we don't block the response indefinitely
      // but the insert has a fighting chance to land. Mirrors
      // /api/telemetry.js lines ~178-183.
      const cap = new Promise((resolve) => setTimeout(resolve, 500));
      await Promise.race([
        Promise.allSettled([firstUsePromise, translatedPromise]),
        cap,
      ]);
    }

    return json(200, {
      ok: true,
      event_id: eventId,
      anon_session_id: anonSessionId,                      // echo so client can carry forward
      anon_session_synthetic: anonSessionSynthetic,        // hint: client may want to set its own cookie
      ...result,
    });
  } catch (err) {
    const durationMs = Date.now() - t0;
    console.error('translate: all engines failed', err.message, err.attempts);

    // Cascade fully failed — emit a translation_failed row so trust-gap /
    // pipeline-health surfaces still know an attempt happened. Engine name
    // is the last attempted (best signal we have for which provider was
    // serving when we gave up). Founder decision: enum has the value;
    // emit on cascade-fail catch.
    const attempts = Array.isArray(err.attempts) ? err.attempts : [];
    const lastEngine = attempts.length ? attempts[attempts.length - 1]?.source : null;
    const failedPromise = emitTranslatedEvent({
      eventId,
      anonSessionId,
      authHeader: req.headers.get('authorization'),
      engine: lastEngine,
      confidence: null,
      text,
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
