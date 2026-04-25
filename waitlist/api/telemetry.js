// Vercel Edge Function — translation telemetry sink.
//
// POST /api/telemetry with a metadata-only event. Best-effort: returns
// 202 in <100ms p95 on validation success even if the downstream insert
// fails. On insert failure we log to public.event_insert_errors via the
// shared helper from Slice C (logInsertError) so we don't drop signal on
// the floor — the row is still visible in the founder report's pipeline
// health view.
//
// Body schema (Slice A scoping doc):
//   {
//     event_id?:                    uuid,                  // server fills if absent
//     parent_event_id?:             uuid,                  // required for thumbs/copied/played/shared
//     anon_session_id:              uuid,                  // required
//     event_type:                   'translated' | 'thumbs_up' | 'thumbs_down' | 'copied' | 'played' | 'shared',
//     engine?:                      string,
//     confidence_tier?:             string,                // 'confident' | 'likely' | 'uncertain' | 'pending' | 'unavailable' | 'deferred'
//     back_translation_divergence?: number,                // 0–1
//     glossary_hit_count?:          int,
//     input_lang?:                  string,                // BCP-47
//     output_lang?:                 string,
//     duration_ms?:                 int,
//     input_text_hash?:             string,                // client-computed sha256 hex
//     tts_used?:                    bool,
//     tts_failed?:                  bool
//   }
//
// Bearer is OPTIONAL. Server derives auth_user_id from Bearer if present
// (same /auth/v1/user pattern as signin-event.js). Anon emission is keyed
// on anon_session_id alone — that's set on the landing page by Slice B.
//
// Latency rules — gotcha #18 (Vercel Edge fire-and-forget can be killed
// before resolving). We use ctx.waitUntil(promise) to keep the insert
// running after the 202 returns; if waitUntil isn't available we fall
// back to awaiting the insert under a 500ms cap so a slow Supabase can't
// hang the client.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

import { logInsertError } from './_lib/event-insert-error.js';

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

const ALLOWED_EVENT_TYPES = new Set([
  'translated',
  'thumbs_up',
  'thumbs_down',
  'copied',
  'played',
  'shared',
]);

const ALLOWED_CONFIDENCE_TIERS = new Set([
  'confident', 'likely', 'uncertain',
  'pending', 'unavailable', 'deferred',
]);

const ALLOWED_LANGS = /^[a-z]{2,3}(-[A-Z]{2})?$/;       // de, en, pt-BR, etc.
const SHA256_HEX    = /^[0-9a-f]{64}$/i;
const UUID_RE       = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENGINE_RE     = /^[a-z0-9_+-]{1,80}$/i;            // gemini | groq | mymemory | helsinki | groq-whisper+gemini — cap matches strField truncation (80)

export default async function handler(req, ctx) {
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

  if (typeof body?.anon_session_id !== 'string' || !UUID_RE.test(body.anon_session_id)) {
    return json(400, { error: 'invalid_anon_session_id' });
  }
  const anonSessionId = body.anon_session_id;

  // event_id — caller may pre-generate (so the response can echo it back),
  // or omit and let the DB default fill it. We always echo back what we'll
  // insert so the client can link follow-ups via parent_event_id.
  let eventId = null;
  if (body?.event_id != null && body.event_id !== '') {
    if (typeof body.event_id !== 'string' || !UUID_RE.test(body.event_id)) {
      return json(400, { error: 'invalid_event_id' });
    }
    eventId = body.event_id;
  } else {
    eventId = crypto.randomUUID();
  }

  // parent_event_id — required for follow-up events (thumbs/copied/played/shared).
  // Per spec: if event_type != 'translated' and parent_event_id is missing,
  // we LOG to event_insert_errors but still return 202 to the client.
  let parentEventId = null;
  if (body?.parent_event_id != null && body.parent_event_id !== '') {
    if (typeof body.parent_event_id !== 'string' || !UUID_RE.test(body.parent_event_id)) {
      return json(400, { error: 'invalid_parent_event_id' });
    }
    parentEventId = body.parent_event_id;
  }
  const missingParent = eventType !== 'translated' && parentEventId === null;

  // Optional shape fields. Validate cheaply — anything that fails reverts
  // to null rather than 400'ing the whole event, because losing a single
  // field is preferable to losing the whole row.
  const engine             = strField(body?.engine, ENGINE_RE);
  const confidenceTier     = strField(body?.confidence_tier, null, ALLOWED_CONFIDENCE_TIERS);
  const inputLang          = strField(body?.input_lang, ALLOWED_LANGS);
  const outputLang         = strField(body?.output_lang, ALLOWED_LANGS);
  const inputTextHash      = strField(body?.input_text_hash, SHA256_HEX);
  const glossaryHitCount   = intField(body?.glossary_hit_count, 0, 1000);
  const durationMs         = intField(body?.duration_ms, 0, 600_000);
  const backTransDivergence = numField(body?.back_translation_divergence, 0, 1);
  const ttsUsed            = boolField(body?.tts_used);
  const ttsFailed          = boolField(body?.tts_failed);

  // Resolve auth_user_id from Bearer if present. Failure (no Bearer, bad
  // token, network blip on Supabase) is silent — the event still lands,
  // just keyed only on anon_session_id.
  const authHeader = req.headers.get('authorization') || '';

  const payload = {
    event_id:        eventId,
    parent_event_id: parentEventId,
    anon_session_id: anonSessionId,
    event_type:      eventType,
    engine,
    confidence_tier: confidenceTier,
    back_translation_divergence: backTransDivergence,
    glossary_hit_count: glossaryHitCount,
    input_lang:      inputLang,
    output_lang:     outputLang,
    duration_ms:     durationMs,
    input_text_hash: inputTextHash,
    tts_used:        ttsUsed,
    tts_failed:      ttsFailed,
  };

  // The actual side-effect: resolve auth_user_id, then insert. Wrapped so
  // we can hand it to ctx.waitUntil — gotcha #18 says fire-and-forget
  // .catch() promises can be killed before resolving on Edge.
  const sideEffect = (async () => {
    if (missingParent) {
      // Schema demands parent_event_id for non-translated events. Log and
      // skip the insert — still 202 to the client (best-effort principle).
      await logInsertError(
        'translation_events',
        new Error('missing_parent_event_id_for_non_translated'),
        payload,
      );
      return;
    }
    const authUserId = await resolveAuthUserId(authHeader);
    await insertEvent({ ...payload, auth_user_id: authUserId });
  })();

  // Prefer waitUntil — keeps the function alive after the response so the
  // insert finishes without blocking the client. If the runtime didn't
  // pass a context (older Edge runtime / local mock), fall back to a
  // bounded await so we don't drop the row entirely.
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(sideEffect.catch((err) => {
      console.error('telemetry side-effect failed (non-fatal)', err?.message);
    }));
  } else {
    const cap = new Promise((resolve) => setTimeout(resolve, 500));
    await Promise.race([
      sideEffect.catch((err) => console.error('telemetry side-effect failed (non-fatal)', err?.message)),
      cap,
    ]);
  }

  // Echo event_id so the caller can reference it. Translate/voice-translate
  // already return event_id directly on the response, but if a client posts
  // a fresh thumbs event without pre-generating one, this lets them link
  // future follow-ups (e.g. a thumbs_down → "what should it have said" edit).
  return json(202, { ok: true, event_id: eventId });
}

async function insertEvent(row) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/translation_events`, {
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
      const err = new Error(`supabase_insert_${res.status}: ${errText.slice(0, 300)}`);
      console.error('translation_events insert failed', res.status, errText);
      // Slice C contract — log to event_insert_errors rather than swallowing.
      await logInsertError('translation_events', err, row);
    }
  } catch (err) {
    console.error('translation_events insert threw (non-fatal)', err?.message);
    await logInsertError('translation_events', err, row).catch(() => {});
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

// ── Field validators — silent-coerce-to-null on bad input.
// The principle: lose one field, never lose a whole row. The DB has
// nullable columns for all of these; bad data on a single field becomes
// null instead of 400'ing the request.
function strField(v, regex, allowSet) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t) return null;
  if (allowSet && !allowSet.has(t)) return null;
  if (regex && !regex.test(t))      return null;
  return t.slice(0, 80);
}
function intField(v, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  if (n < min || n > max) return null;
  return n;
}
function numField(v, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (v < min || v > max) return null;
  return v;
}
function boolField(v) {
  if (typeof v !== 'boolean') return null;
  return v;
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
