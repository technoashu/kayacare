// Mark first_use_at on the signed-in user's public.users row.
// Fire-and-forget — never fails the translation if the write fails.
//
// Pattern:
//   1. Read the Bearer token from the request's Authorization header.
//   2. Resolve it to a user via Supabase's /auth/v1/user endpoint
//      (validates JWT + returns user data).
//   3. PATCH public.users where auth_user_id = <user.id> AND first_use_at IS NULL
//      (PostgREST filters make this idempotent — subsequent calls are no-ops).
//
// Called after a successful translation in /api/translate and /api/voice-translate.

import { sendWelcomeEmail } from './welcome-email.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function resolveAuthUser(authHeader) {
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) return null;
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return null;
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON_KEY, authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

export async function markFirstUse(authHeader, eventType = 'translation') {
  const user = await resolveAuthUser(authHeader);
  if (!user) return;
  try {
    // return=representation lets us detect whether the row actually got
    // updated (i.e. first_use_at was null before this call). If the array
    // is empty the user already had first_use_at set — a no-op.
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(user.id)}&first_use_at=is.null`,
      {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          authorization: `Bearer ${SERVICE_KEY}`,
          'content-type': 'application/json',
          prefer: 'return=representation',
        },
        body: JSON.stringify({
          first_use_at: new Date().toISOString(),
          first_use_type: eventType,
        }),
      }
    );
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows.length > 0) {
        // First-use moment just happened — fire the welcome email.
        // welcome-email.js has its own CAS guard against duplicates.
        sendWelcomeEmail(user.id).catch(() => {});
      }
    }
  } catch (err) {
    console.error('markFirstUse failed (non-fatal)', err?.message);
  }
}

// Accumulate voice-translation minutes against the user's usage counter.
// durationSec is a client hint (from MediaRecorder start/stop). We cap it
// server-side at 120s per call to keep one long recording from blowing out
// the meter; this is a soft rate limit, not a security boundary.
export async function trackVoiceMinutes(authHeader, durationSec) {
  const user = await resolveAuthUser(authHeader);
  if (!user) return;
  const capped = Math.max(0, Math.min(120, Number(durationSec) || 0));
  if (capped <= 0) return;
  const minutes = +(capped / 60).toFixed(3);
  try {
    // Use PostgREST's RPC-less increment trick via direct SQL through Supabase
    // isn't available — fetch current value and PATCH with new total.
    const getRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(user.id)}&select=voice_minutes_used`,
      { headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` } }
    );
    if (!getRes.ok) return;
    const rows = await getRes.json().catch(() => []);
    const current = Array.isArray(rows) && rows[0]?.voice_minutes_used != null
      ? Number(rows[0].voice_minutes_used)
      : 0;
    const next = +(current + minutes).toFixed(3);
    await fetch(
      `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(user.id)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          authorization: `Bearer ${SERVICE_KEY}`,
          'content-type': 'application/json',
          prefer: 'return=minimal',
        },
        body: JSON.stringify({ voice_minutes_used: next }),
      }
    );
  } catch (err) {
    console.error('trackVoiceMinutes failed (non-fatal)', err?.message);
  }
}
