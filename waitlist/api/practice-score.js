// Vercel Edge Function — Practice Mode scoring.
// Takes { referenceEn, learnerGuess } and returns a score (0-100), verdict,
// what the learner got / missed, and a practical tip. Uses the score cascade
// (Gemini → Groq) so it stays up when Gemini rate-limits.

import { cascadeScore } from './_lib/engines.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  const referenceEn = typeof body.referenceEn === 'string' ? body.referenceEn.trim() : '';
  const learnerGuess = typeof body.learnerGuess === 'string' ? body.learnerGuess.trim() : '';

  if (!referenceEn)  return json(400, { error: 'missing_reference' });
  if (!learnerGuess) return json(400, { error: 'empty_guess' });
  if (learnerGuess.length > 500) return json(400, { error: 'guess_too_long', max: 500 });

  try {
    const result = await cascadeScore({ referenceEn, learnerGuess });
    return json(200, { ok: true, ...result });
  } catch (err) {
    console.error('practice-score: all engines failed', err.message, err.attempts);
    return json(503, {
      error: 'all_score_engines_failed',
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
