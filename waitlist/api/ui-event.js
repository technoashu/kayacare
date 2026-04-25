// Vercel Edge Function — UI emitter event ingest (Slice B).
//
// POST /api/ui-event with JSON body:
//   {
//     event_type:       'landing_visited' | 'onboarding_viewed' | ... ,
//     anon_session_id?: string (uuid)   // optional in body — falls back to cookie
//     payload?:         object (small JSON)
//   }
//
// Behaviour:
//  - Best-effort. Returns 202 within ~100ms p95 even on validation failure
//    (logged via logInsertError(...) for the source 'ui_events').
//  - Bearer optional. If present, server resolves auth_user_id from
//    Supabase /auth/v1/user (same call as signin-event.js).
//  - anon_session_id resolution (handled by ensureAnonSessionId): cookie
//    first, then body's `anon_session_id` field, then a fresh UUID as
//    last-resort. Cookie issuance is owned entirely by the inline page
//    scripts (index.html, pricing.html, /app/onboarding/, /app/consent/)
//    — this endpoint never sets cookies.
//  - Insert is awaited but capped at 500ms via Promise.race. Edge can
//    terminate the function as soon as we return the response (gotcha
//    #18 — Vercel Edge fire-and-forget); awaiting briefly keeps the
//    insert in-flight without burning latency on a slow Supabase.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

import { ensureAnonSessionId } from './_lib/anon-session.js';
import { logInsertError } from './_lib/event-insert-error.js';

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

const ALLOWED_EVENT_TYPES = new Set([
  'landing_visited',
  'onboarding_viewed',
  'onboarding_skipped',
  'onboarding_completed',
  'language_picker_opened',
  'language_picker_tapped',
  'pricing_viewed',
  'consent_started',
  'consent_submitted',
]);

// Cap on payload size so we don't accidentally store giant blobs.
const MAX_PAYLOAD_CHARS = 4000;

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST')    return json(405, { error: 'method_not_allowed' });

  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    // Misconfigured server — telemetry can't reach Supabase. Still return
    // 202 so the client doesn't see a useless error; log to console.
    console.error('ui-event: server misconfigured (missing supabase env)');
    return accepted();
  }

  // Parse body — tolerant of garbage. On parse failure log + 202.
  let body = null;
  try {
    body = await req.json();
  } catch {
    await safeLog('ui_events', new Error('invalid_json'), { reason: 'invalid_json' });
    return accepted();
  }

  const eventType = typeof body?.event_type === 'string' ? body.event_type.trim() : '';
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    await safeLog('ui_events', new Error('invalid_event_type'), { event_type: body?.event_type });
    return accepted();
  }

  // Resolve session id: cookie wins, then body.anon_session_id, then a
  // freshly minted UUID (defensive only — the inline page scripts always
  // set the cookie before any /api/ui-event call).
  const { anonSessionId } = ensureAnonSessionId(req, body);

  // Payload is optional. We keep it as-is (jsonb) but enforce a size cap
  // so a buggy client can't flood the table with 1MB blobs.
  let payload = null;
  if (body?.payload != null) {
    if (typeof body.payload !== 'object' || Array.isArray(body.payload)) {
      await safeLog('ui_events', new Error('invalid_payload_shape'), { event_type: eventType });
      // Still attempt insert without payload — the event type alone is useful.
    } else {
      const s = safeStringify(body.payload);
      if (s && s.length <= MAX_PAYLOAD_CHARS) {
        payload = body.payload;
      } else {
        await safeLog('ui_events', new Error('payload_too_large'), {
          event_type: eventType,
          chars: s?.length || 0,
        });
      }
    }
  }

  const authHeader = req.headers.get('authorization') || '';

  // Cap the insert at 500ms so a slow Supabase can't hang the response.
  // On timeout we still return 202 — the insert may still complete server
  // side. If it errors we log to event_insert_errors and surface 'red' in
  // pipeline_health; we never fail the client.
  const insertPromise = recordEvent({
    authHeader,
    eventType,
    anonSessionId,
    payload,
  }).catch((err) => {
    console.error('ui-event record failed (non-fatal)', err?.message);
  });
  const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 500));
  await Promise.race([insertPromise, timeoutPromise]);

  return accepted();
}

async function recordEvent({ authHeader, eventType, anonSessionId, payload }) {
  const authUserId = await resolveAuthUserId(authHeader);

  const row = {
    anon_session_id: anonSessionId,
    auth_user_id:    authUserId,
    event_type:      eventType,
    payload:         payload,
  };

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/ui_events`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      await safeLog('ui_events', new Error(`insert_failed_${res.status}: ${errText.slice(0, 200)}`), row);
    }
  } catch (err) {
    await safeLog('ui_events', err instanceof Error ? err : new Error(String(err)), row);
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

// `logInsertError` is owned by Slice C. Wrap calls so any breakage in the
// error-logging path itself can't take down /api/ui-event.
async function safeLog(source, err, payload) {
  try {
    await logInsertError(source, err, payload);
  } catch (logErr) {
    console.error('ui-event: logInsertError threw', logErr?.message);
  }
}

function safeStringify(obj) {
  try { return JSON.stringify(obj); } catch { return null; }
}

function accepted() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 202,
    headers: buildHeaders(),
  });
}
function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(),
  });
}
function buildHeaders() {
  return {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, apikey',
  };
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
