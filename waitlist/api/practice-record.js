// Vercel Edge Function — record a scored practice attempt.
//
// POST /api/practice-record with JSON body:
//   { card_id: string, score: number|null, verdict: string }
//
// Auth-required. Unlike signin-event (best-effort telemetry), this endpoint
// must land the row — Today/Lifetime totals on the practice page come from
// public.practice_totals which reads practice_attempts. Missed insert =
// missed score. We return 401/400 on problems instead of silently succeeding.
//
// Resolves the Bearer access token via Supabase's /auth/v1/user endpoint
// (same pattern as mark-first-use.js). practice_attempts.auth_user_id is the
// UUID from auth.users — exactly what that endpoint returns — so we insert
// it directly. No public.users lookup needed.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

const ALLOWED_VERDICTS = new Set([
  'correct', 'close', 'partial', 'wrong', 'skipped', 'unscored',
]);

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST')    return json(405, { error: 'method_not_allowed' });

  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    return json(500, { error: 'server_misconfigured' });
  }

  // ── Auth ───────────────────────────────────────────────────────────
  const authHeader = req.headers.get('authorization') || '';
  const authUserId = await resolveAuthUserId(authHeader);
  if (!authUserId) return json(401, { error: 'unauthorized' });

  // ── Parse + validate ───────────────────────────────────────────────
  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  // card_id: non-empty string, max 64 chars
  const cardId = typeof body?.card_id === 'string' ? body.card_id.trim() : '';
  if (!cardId || cardId.length > 64) {
    return json(400, { error: 'invalid_card_id' });
  }

  // verdict: one of the allow-list
  const verdict = typeof body?.verdict === 'string' ? body.verdict.trim() : '';
  if (!ALLOWED_VERDICTS.has(verdict)) {
    return json(400, { error: 'invalid_verdict' });
  }

  // score: integer 0–100 OR null (null required for verdict='skipped' /
  // 'unscored'; we allow null on any verdict for simplicity).
  let score = body?.score;
  if (score === undefined) score = null;
  if (score !== null) {
    if (typeof score !== 'number' || !Number.isFinite(score) || !Number.isInteger(score) || score < 0 || score > 100) {
      return json(400, { error: 'invalid_score' });
    }
  }

  // ── Insert ─────────────────────────────────────────────────────────
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/practice_attempts`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({
        auth_user_id: authUserId,
        card_id:      cardId,
        score:        score,
        verdict:      verdict,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('practice-record insert failed', res.status, errText);
      return json(500, { error: 'insert_failed' });
    }
  } catch (err) {
    console.error('practice-record insert threw', err?.message);
    return json(500, { error: 'insert_threw' });
  }

  return json(200, { ok: true });
}

async function resolveAuthUserId(authHeader) {
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) return null;
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON_KEY, authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id || null;
  } catch {
    return null;
  }
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, apikey',
    },
  });
}
function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, apikey',
      'access-control-max-age': '86400',
    },
  });
}
