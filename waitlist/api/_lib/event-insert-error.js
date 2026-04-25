// Best-effort logger for telemetry-insert failures.
//
// Used by every best-effort telemetry endpoint (signin-event, telemetry,
// ui-event) when their primary insert fails. Writes a row to
// public.event_insert_errors via the service role.
//
// Contract (stable — sibling slices import this):
//   logInsertError(source: string, error: Error, payload: any): Promise<void>
//
// Behaviour:
//  - Never throws. The whole point is to avoid making the calling endpoint's
//    failure path noisier. If logging itself fails we console.error and
//    return — no rethrow, no retries, no infinite loops.
//  - Awaitable but the caller can fire-and-forget. The endpoint already
//    races a 500ms timeout in most cases.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

/**
 * Log an insert failure to public.event_insert_errors.
 *
 * @param {string} source         — short identifier of the originating table or
 *                                  endpoint, e.g. 'signin_events',
 *                                  'translation_events', 'ui_events'.
 * @param {Error|unknown} error   — the error thrown / received from the
 *                                  failed insert. We extract .message; if it's
 *                                  not an Error we String() it.
 * @param {any} payload           — the original payload that was being inserted.
 *                                  Stored as jsonb. Best-effort: if it can't be
 *                                  serialized we store {note: 'unserializable_payload'}.
 * @returns {Promise<void>}       — never rejects.
 */
export async function logInsertError(source, error, payload) {
  // Defence: if env is missing, just console.error. The endpoint is
  // already in its failure path; no point compounding the noise.
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error('logInsertError skipped (env missing)', { source });
    return;
  }

  // Normalise inputs. Each step is wrapped because the caller is already
  // in an error state — we don't trust anything they passed us.
  let errorMessage;
  try {
    errorMessage = error instanceof Error
      ? (error.message || error.toString())
      : String(error);
  } catch {
    errorMessage = 'unknown_error';
  }
  if (typeof errorMessage !== 'string') errorMessage = String(errorMessage);
  // Cap so a giant stack trace doesn't blow up the row.
  if (errorMessage.length > 2000) errorMessage = errorMessage.slice(0, 2000);

  let safePayload;
  try {
    // Round-trip through JSON to drop functions, undefined, BigInts, etc.
    safePayload = payload === undefined ? null : JSON.parse(JSON.stringify(payload));
  } catch {
    safePayload = { note: 'unserializable_payload' };
  }

  const safeSource = (typeof source === 'string' && source.length > 0)
    ? source.slice(0, 200)
    : 'unknown';

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/event_insert_errors`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({
        source:        safeSource,
        error_message: errorMessage,
        error_payload: safePayload,
      }),
    });
    if (!res.ok) {
      // Logging the logger's failure. Don't recurse — just console.error.
      const errText = await res.text().catch(() => '');
      console.error('logInsertError write failed (non-fatal)', res.status, errText);
    }
  } catch (err) {
    // Same — never rethrow.
    console.error('logInsertError threw (non-fatal)', err?.message || err);
  }
}
