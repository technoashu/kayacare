// Vercel Edge Function — Kaya text translation endpoint.
// Thin orchestrator: delegates to the engine cascade in _lib/engines.js.
// Cascade order: Gemini 2.5 Flash-Lite → Groq Llama 3.3 70B → DeepL → Helsinki-NLP.
// Each engine is tried in turn when the previous one returns a rate-limit,
// quota, or availability error.

import { cascadeText } from './_lib/engines.js';
import { markFirstUse } from './_lib/mark-first-use.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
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

  try {
    const result = await cascadeText({ text, from, to });
    // Record first-use event for signup counting (fire-and-forget, non-blocking)
    markFirstUse(req.headers.get('authorization'), 'translation').catch(() => {});
    return json(200, { ok: true, ...result });
  } catch (err) {
    console.error('translate: all engines failed', err.message, err.attempts);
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
