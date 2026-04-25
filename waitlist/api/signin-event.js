// Vercel Edge Function — signup/signin funnel telemetry.
//
// POST /api/signin-event with JSON body:
//   { anon_session_id?: string (uuid), event_type: string, failure_reason?: string }
//
// Behaviour:
//  - Validates event_type against a fixed allow-list (rejects others 400).
//  - If a Bearer token is present, resolves auth_user_id via Supabase's
//    /auth/v1/user endpoint (same call as mark-first-use.js). Failures
//    are swallowed silently — auth_user_id just stays null.
//  - Stores the User-Agent header verbatim.
//  - Awaits the insert (capped at 500ms via Promise.race) so Edge-runtime
//    termination doesn't drop telemetry on the floor. On timeout we still
//    return 202 — insert may still finish server-side, telemetry is
//    best-effort.
//  - failure_reason is sanitised: email-like substrings are replaced with
//    [email] before insert, then truncated to 500 chars.
//  - Downstream Supabase errors no longer get swallowed: they go to
//    public.event_insert_errors via logInsertError (Slice C). The client
//    still sees 202 — the founder sees the failure in pipeline_health.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

import { logInsertError } from './_lib/event-insert-error.js';

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

const ALLOWED_EVENT_TYPES = new Set([
  'signup_email_submitted',
  'signup_password_set',
  'signup_email_verified',
  'signin_attempted',
  'signin_succeeded',
  'signin_failed',
  'forgot_password_requested',
  'forgot_password_completed',
]);

// Loose UUID check — we don't need RFC-perfect validation, just enough
// to reject obvious garbage before it hits the DB.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST')    return json(405, { error: 'method_not_allowed' });

  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    return json(500, { error: 'server_misconfigured' });
  }

  // ── Parse + validate ───────────────────────────────────────────────
  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  const eventType = typeof body?.event_type === 'string' ? body.event_type.trim() : '';
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return json(400, { error: 'invalid_event_type' });
  }

  let anonSessionId = null;
  if (body?.anon_session_id != null && body.anon_session_id !== '') {
    if (typeof body.anon_session_id !== 'string' || !UUID_RE.test(body.anon_session_id)) {
      return json(400, { error: 'invalid_anon_session_id' });
    }
    anonSessionId = body.anon_session_id;
  }

  let failureReason = null;
  if (body?.failure_reason != null && body.failure_reason !== '') {
    if (typeof body.failure_reason !== 'string') {
      return json(400, { error: 'invalid_failure_reason' });
    }
    // Scrub email-like substrings so PII doesn't leak into telemetry.
    failureReason = body.failure_reason
      .replace(/\S+@\S+\.\S+/g, '[email]')
      .slice(0, 500);
  }

  const authHeader = req.headers.get('authorization') || '';
  const userAgent  = req.headers.get('user-agent') || null;

  // Await the insert but cap it at 500ms so a slow Supabase can't hang the
  // client. On timeout we still return 202 — telemetry is best-effort and
  // Edge termination after response would drop a truly fire-and-forget call.
  const insertPromise = recordEvent({ authHeader, eventType, anonSessionId, failureReason, userAgent })
    .catch((err) => console.error('signin-event record failed (non-fatal)', err?.message));
  const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 500));
  await Promise.race([insertPromise, timeoutPromise]);

  return json(202, { ok: true });
}

async function recordEvent({ authHeader, eventType, anonSessionId, failureReason, userAgent }) {
  const authUserId = await resolveAuthUserId(authHeader);

  const payload = {
    anon_session_id: anonSessionId,
    auth_user_id:    authUserId,
    event_type:      eventType,
    failure_reason:  failureReason,
    user_agent:      userAgent,
  };

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/signin_events`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      // Forward to event_insert_errors so pipeline_health sees it.
      // Status + body in the error message gives enough to debug from SQL.
      await logInsertError(
        'signin_events',
        new Error(`insert failed ${res.status}: ${errText}`),
        payload
      );
    }
  } catch (err) {
    await logInsertError('signin_events', err, payload);
  }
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
