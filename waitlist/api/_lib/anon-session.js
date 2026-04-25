// Anonymous session cookie helper — Slice B.
//
// `kaya_anon_session_id` is the join key for telemetry across the user's
// pre-auth and post-auth lifetime. It's issued the first time any
// kayacare.app page is requested and persists for one year. Same cookie
// before signup, after signin, and during translator use — so we can
// stitch a funnel without a server-side identity service.
//
// Cookie attributes (locked per scoping doc), set inline by every page
// (index.html, pricing.html, /app/onboarding/, /app/consent/):
//   Path=/, Max-Age=31536000 (1 year), SameSite=Lax, Secure,
//   NOT HttpOnly — client JS reads it for emission to /api/telemetry
//   and /api/ui-event. The client cannot forge a session id that wasn't
//   already in the cookie, so non-HttpOnly is fine: the worst a hostile
//   page script can do is read its own session id.
//
// NOTE: As of the post-review simplification, this helper only READS the
// cookie / body to derive an anon_session_id server-side — it no longer
// returns a Set-Cookie. Issuance happens entirely on the client across
// the four entry-point pages above. (Future subdomain split would add
// `Domain=.kayacare.app` to those inline document.cookie writes.)
//
// This module is Edge-runtime safe — no node:crypto imports. UUIDv4 is
// generated via WebCrypto.

const COOKIE_NAME = 'kaya_anon_session_id';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve an anon session id for a request. Lookup order:
 *   1) `kaya_anon_session_id` cookie (the canonical source — clients
 *      always set it inline before any /api/ui-event call).
 *   2) `body.anon_session_id` if it's a valid UUID. This handles cases
 *      where the client passed it explicitly (translation_events,
 *      cross-domain testing, or stale-cache cookie/JS desync) — we
 *      prefer the body-supplied id over a freshly minted one to avoid
 *      fragmenting join keys.
 *   3) Otherwise mint a fresh UUIDv4. Defensive only — under normal
 *      operation steps 1 or 2 win.
 *
 * @param {Request} req — Edge request
 * @param {object} [parsedBody] — already-parsed JSON body (optional)
 * @returns {{ anonSessionId: string }}
 *   - anonSessionId: always a valid UUIDv4
 */
export function ensureAnonSessionId(req, parsedBody) {
  const cookieHeader = req.headers.get('cookie') || '';
  const fromCookie = readCookie(cookieHeader, COOKIE_NAME);
  if (fromCookie && UUID_RE.test(fromCookie)) {
    return { anonSessionId: fromCookie };
  }

  const fromBody =
    parsedBody && typeof parsedBody.anon_session_id === 'string'
      ? parsedBody.anon_session_id
      : null;
  if (fromBody && UUID_RE.test(fromBody)) {
    return { anonSessionId: fromBody };
  }

  return { anonSessionId: crypto.randomUUID() };
}

/**
 * Parse a single cookie value out of a Cookie header. Tolerant of
 * whitespace + multiple cookies separated by `;`.
 */
export function readCookie(cookieHeader, name) {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k !== name) continue;
    return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

export const ANON_SESSION_COOKIE_NAME = COOKIE_NAME;
