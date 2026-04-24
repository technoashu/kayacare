// Vercel Edge Function — Paddle webhook receiver.
// Signature verification via HMAC-SHA256 against PADDLE_WEBHOOK_SECRET.
// On transaction.completed:
//   1. Verify signature — reject silently (401) on any mismatch.
//   2. Resolve customer email via Paddle's /customers API (with PADDLE_API_KEY).
//   3. Match to public.users by email; if found, set paid_at + paid_tier +
//      paid_transaction_id on that row.
//   4. ALWAYS log the event to public.paddle_transactions (matched or not)
//      so manual reconciliation is possible.
// Idempotency: event_id is UNIQUE in paddle_transactions. If Paddle retries,
// the insert conflicts and we return 200 (no double-credit).
//
// Env vars required:
//   - PADDLE_WEBHOOK_SECRET  (Paddle dashboard → Notifications → endpoint → notification key)
//   - PADDLE_API_KEY         (Paddle dashboard → Developer Tools → API Keys — server-side)
//   - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (existing)

export const config = { runtime: 'edge' };

const PADDLE_WEBHOOK_SECRET = process.env.PADDLE_WEBHOOK_SECRET;
const PADDLE_API_KEY        = process.env.PADDLE_API_KEY;
const SUPABASE_URL          = process.env.SUPABASE_URL;
const SERVICE_KEY           = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Events we actually act on. Everything else is logged-then-ignored so
// nothing is silently dropped but we don't try to "pay" users on unrelated
// events.
const ACT_ON_EVENTS = new Set(['transaction.completed']);

export default async function handler(req) {
  if (req.method !== 'POST') return text(405, 'method_not_allowed');
  if (!PADDLE_WEBHOOK_SECRET || !SUPABASE_URL || !SERVICE_KEY) {
    console.error('paddle-webhook: server misconfigured (missing env)');
    return text(500, 'misconfigured');
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get('paddle-signature') || '';

  // Paddle-Signature format: "ts=<unix-seconds>;h1=<hex-hmac>"
  const parts = parseSigHeader(sigHeader);
  if (!parts.ts || !parts.h1) return text(401, 'bad_signature');

  const expected = await hmacSha256Hex(PADDLE_WEBHOOK_SECRET, `${parts.ts}:${rawBody}`);
  if (!timingSafeEqual(expected, parts.h1)) {
    console.warn('paddle-webhook: signature mismatch');
    return text(401, 'invalid_signature');
  }

  let event;
  try { event = JSON.parse(rawBody); }
  catch { return text(400, 'invalid_json'); }

  const eventId   = event?.event_id;
  const eventType = event?.event_type;
  if (!eventId || !eventType) return text(400, 'invalid_event');

  // Log + process in one go. If we can't reach Supabase we return 500 so
  // Paddle retries — idempotency is guaranteed by the unique event_id index.
  try {
    if (ACT_ON_EVENTS.has(eventType)) {
      await handleTransactionCompleted(event);
    } else {
      // Log non-actioned events too, so nothing is silently dropped
      await logEvent(event, null, null);
    }
  } catch (err) {
    console.error('paddle-webhook: processing failed', err?.message);
    return text(500, 'processing_failed');
  }

  return text(200, 'ok');
}

// ---------- handlers ----------

async function handleTransactionCompleted(event) {
  const txn = event.data || {};
  const customerId = txn.customer_id || null;
  const items = Array.isArray(txn.items) ? txn.items : [];
  const priceId = items[0]?.price?.id || null;
  const amount  = Number(txn.details?.totals?.total || 0);
  const currency = txn.currency_code || null;

  // Resolve customer email via Paddle API (not always in webhook payload).
  let email = null;
  if (customerId && PADDLE_API_KEY) {
    email = await fetchCustomerEmail(customerId);
  }

  // Match email → public.users row
  let matchedAuthUserId = null;
  if (email) {
    matchedAuthUserId = await lookupAuthUserByEmail(email);
  }

  // Mark matched user as paid (if found)
  if (matchedAuthUserId) {
    await markUserPaid(matchedAuthUserId, txn.id);
  }

  // Always log the event — matched or not — for audit + manual reconciliation
  await logEvent(event, email, matchedAuthUserId);
}

async function fetchCustomerEmail(customerId) {
  try {
    const res = await fetch(`https://api.paddle.com/customers/${encodeURIComponent(customerId)}`, {
      headers: { authorization: `Bearer ${PADDLE_API_KEY}` },
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    return body?.data?.email || null;
  } catch { return null; }
}

async function lookupAuthUserByEmail(email) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(email)}&select=auth_user_id&limit=1`,
    { headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` } }
  );
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return rows[0]?.auth_user_id || null;
}

async function markUserPaid(authUserId, transactionId) {
  await fetch(
    `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(authUserId)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({
        paid_at:             new Date().toISOString(),
        paid_tier:           'founding',
        paid_transaction_id: transactionId,
      }),
    }
  );
}

async function logEvent(event, email, matchedAuthUserId) {
  const txn = event.data || {};
  const items = Array.isArray(txn.items) ? txn.items : [];
  // Idempotent insert: on conflict (event_id) do nothing. PostgREST does this
  // via the "resolution=ignore-duplicates" prefer header.
  await fetch(`${SUPABASE_URL}/rest/v1/paddle_transactions`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      'content-type': 'application/json',
      prefer: 'return=minimal, resolution=ignore-duplicates',
    },
    body: JSON.stringify({
      event_id:             event.event_id,
      event_type:           event.event_type,
      transaction_id:       txn.id || '(none)',
      customer_id:          txn.customer_id || null,
      customer_email:       email,
      matched_auth_user_id: matchedAuthUserId,
      price_id:             items[0]?.price?.id || null,
      amount_cents:         Number(txn.details?.totals?.total || 0) || null,
      currency:             txn.currency_code || null,
      raw_payload:          event,
    }),
  });
}

// ---------- signature helpers ----------

function parseSigHeader(header) {
  const out = {};
  header.split(';').forEach(part => {
    const [k, v] = part.split('=');
    if (k && v) out[k.trim()] = v.trim();
  });
  return out;
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// Constant-time string compare — avoids timing attacks on the signature check.
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function text(status, body) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
