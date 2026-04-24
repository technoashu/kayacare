// Vercel Edge Function — caregiver profile save.
// POST /api/user-profile with JSON body { display_name, primary_language, german_level? }
// Authenticated via Bearer token (Supabase access token).
// Writes to public.users using the service role, sets onboarded_at = now().

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Allowed enum values. Client should also validate, but server is source of truth.
const PRIMARY_LANGUAGES = new Set([
  'en', 'hi', 'ta', 'te', 'ml', 'kn', 'mr', 'bn', 'ur', 'gu', 'pa', 'as', 'mni', 'ne',
  'tl', 'ceb', 'ilo', 'vi', 'id', 'th',
  'ar', 'fa', 'tr',
  'sw',
  'pl', 'hu', 'ro', 'uk', 'ru', 'bg',
  'es', 'pt', 'pt-BR', 'it', 'fr', 'de',
  'other',
]);

const GERMAN_LEVELS = new Set([
  'beginner',   // "I can follow simple, clear conversations"
  'daily',      // "Day-to-day is fine, medical words trip me up"
  'medical',    // "Medical terms are mostly OK, dialects and accents are hard"
  'confident',  // "I'm confident, I just want a safety check"
  'skip',       // "Prefer not to say"
]);

export default async function handler(req) {
  if (req.method === 'OPTIONS') return corsPreflight();
  if (req.method !== 'POST')    return json(405, { error: 'method_not_allowed' });

  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    return json(500, { error: 'server_misconfigured' });
  }

  // ── Authenticate ───────────────────────────────────────────────────
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return json(401, { error: 'unauthorized' });
  }
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) return json(401, { error: 'unauthorized' });

  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) return json(401, { error: 'invalid_token' });
  const user = await userRes.json();
  if (!user?.id) return json(401, { error: 'invalid_token' });

  // ── Parse + validate ───────────────────────────────────────────────
  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  // Name and language are both optional — users can skip onboarding and
  // fill their profile later. Only app_consent is strictly required because
  // it's the voice-processing permission, not preferences.
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim().slice(0, 32) : '';

  let primaryLanguage = null;
  if (body.primary_language != null && body.primary_language !== '') {
    if (!PRIMARY_LANGUAGES.has(body.primary_language)) {
      return json(400, { error: 'invalid_primary_language' });
    }
    primaryLanguage = body.primary_language;
  }

  let germanLevel = null;
  if (body.german_level != null && body.german_level !== '') {
    if (!GERMAN_LEVELS.has(body.german_level)) return json(400, { error: 'invalid_german_level' });
    germanLevel = body.german_level;
  }

  const appConsent = body.app_consent === true;
  if (!appConsent) return json(400, { error: 'app_consent_required' });

  // ── Persist ─────────────────────────────────────────────────────────
  const patchRes = await fetch(
    `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(user.id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=representation',
      },
      body: JSON.stringify({
        display_name:     displayName || null,
        primary_language: primaryLanguage,
        german_level:     germanLevel,
        onboarded_at:     new Date().toISOString(),
      }),
    }
  );
  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    console.error('user-profile: patch failed', patchRes.status, errText);
    return json(500, { error: 'persist_failed' });
  }

  return json(200, { ok: true });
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
