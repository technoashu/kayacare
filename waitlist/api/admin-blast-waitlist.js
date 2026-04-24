// Vercel Edge Function — one-off "Kaya is live" blast to waitlist members.
// Secret-gated. Idempotent: uses public.waitlist.blast_sent_at as a dedupe
// marker so re-running won't double-send to anyone.
//
// Usage (founder only):
//   curl -X POST 'https://kayacare.app/api/admin-blast-waitlist' \
//     -H 'content-type: application/json' \
//     -d '{"secret":"...","dry_run":true}'           # count only
//   curl -X POST 'https://kayacare.app/api/admin-blast-waitlist' \
//     -H 'content-type: application/json' \
//     -d '{"secret":"...","limit":10}'               # send to first 10
//   curl -X POST 'https://kayacare.app/api/admin-blast-waitlist' \
//     -H 'content-type: application/json' \
//     -d '{"secret":"..."}'                          # send to everyone

export const config = { runtime: 'edge' };

const SUPABASE_URL   = process.env.SUPABASE_URL;
const SERVICE_KEY    = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const ADMIN_SECRET   = process.env.ADMIN_BLAST_SECRET;

const FROM = 'Kaya <hello@kayacare.app>';
const BATCH_SLEEP_MS = 120;   // ~8 req/s, well under Resend's 10/s default

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!SUPABASE_URL || !SERVICE_KEY || !RESEND_API_KEY || !ADMIN_SECRET) {
    return json(500, { error: 'misconfigured' });
  }

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  if (body?.secret !== ADMIN_SECRET) return json(401, { error: 'unauthorized' });

  const dryRun = body.dry_run === true;
  const limit  = Number.isInteger(body.limit) && body.limit > 0 ? Math.min(body.limit, 500) : 500;

  // Fetch un-sent, un-unsubscribed waitlist members
  const listRes = await fetch(
    `${SUPABASE_URL}/rest/v1/waitlist?unsubscribed_at=is.null&blast_sent_at=is.null&select=id,email,name,unsubscribe_token&limit=${limit}`,
    { headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` } }
  );
  if (!listRes.ok) return json(500, { error: 'list_failed', status: listRes.status });
  const rows = await listRes.json().catch(() => []);

  if (dryRun) {
    return json(200, { dry_run: true, pending_count: rows.length, sample_emails: rows.slice(0, 3).map(r => r.email) });
  }

  const results = { sent: 0, failed: 0, errors: [] };
  for (const row of rows) {
    const firstName = (row.name || '').split(' ')[0].trim() || 'there';
    const unsubUrl  = `https://kayacare.app/api/unsubscribe?token=${encodeURIComponent(row.unsubscribe_token)}`;
    const { html, text } = buildBlast(firstName, unsubUrl);

    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: FROM,
          to: [row.email],
          subject: "Kaya is live — come try it",
          html,
          text,
          headers: { 'List-Unsubscribe': `<${unsubUrl}>` },
        }),
      });

      if (r.ok) {
        // Mark as sent
        await fetch(
          `${SUPABASE_URL}/rest/v1/waitlist?id=eq.${row.id}`,
          {
            method: 'PATCH',
            headers: {
              apikey: SERVICE_KEY,
              authorization: `Bearer ${SERVICE_KEY}`,
              'content-type': 'application/json',
              prefer: 'return=minimal',
            },
            body: JSON.stringify({ blast_sent_at: new Date().toISOString() }),
          }
        );
        results.sent++;
      } else {
        const txt = await r.text().catch(() => '');
        results.failed++;
        results.errors.push({ email: row.email, status: r.status, msg: txt.slice(0, 120) });
      }
    } catch (err) {
      results.failed++;
      results.errors.push({ email: row.email, msg: err?.message });
    }
    await sleep(BATCH_SLEEP_MS);
  }

  return json(200, { ...results, total_considered: rows.length });
}

function buildBlast(firstName, unsubUrl) {
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = esc(firstName);

  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#F5F0E6;font-family:'Plus Jakarta Sans',-apple-system,Helvetica,Arial,sans-serif;color:#2A2A28;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F5F0E6;"><tr><td align="center" style="padding:40px 20px;">
<table width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FBFAF5;border-radius:20px;padding:36px 36px 32px;">
  <tr><td style="padding-bottom:22px;">
    <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#6E8E63;vertical-align:middle;margin-right:10px;"></span>
    <span style="font-weight:800;font-size:19px;letter-spacing:-0.02em;color:#2A2A28;vertical-align:middle;">Kaya</span>
  </td></tr>
  <tr><td style="font-size:15.5px;line-height:1.6;color:#2A2A28;padding-bottom:16px;">Hi ${n},</td></tr>
  <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:16px;">When you joined the waitlist, we promised to write the moment Kaya was ready. <strong>It's ready.</strong></td></tr>
  <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:20px;">Kaya is a German translator built for healthcare shifts — medical vocabulary, dialects, elderly speech, and handover language. The words your B1 course didn't cover.</td></tr>
  <tr><td style="padding-bottom:20px;">
    <a href="https://kayacare.app/app/signup/" style="display:inline-block;background:#6E8E63;color:#FBFAF5;text-decoration:none;font-weight:700;font-size:15px;padding:13px 24px;border-radius:12px;">Open Kaya →</a>
  </td></tr>
  <tr><td style="padding:0 0 18px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
      <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Translator</strong> — voice + text, DE &#8644; EN, medical-context aware</td></tr>
      <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Practice mode</strong> — adaptive drills for shift vocabulary, unlimited, free</td></tr>
      <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Patient sessions</strong> — optional, private to your device</td></tr>
    </table>
  </td></tr>
  <tr><td style="font-size:14px;line-height:1.6;color:#5A4E42;padding:14px 16px;background:#F5F0E6;border-radius:10px;">30 free voice minutes/month. Founding member (€29 one-time) unlocks unlimited minutes + every paid feature we ship.</td></tr>
  <tr><td style="font-size:14px;line-height:1.6;color:#2A2A28;padding:22px 0 0;">Reply with anything — feedback, bugs, "this didn't work on my phone." It reaches us directly.</td></tr>
  <tr><td style="font-size:13.5px;color:#2A2A28;padding:18px 0 0;">— The Kaya team</td></tr>
</table>
<div style="font-size:11.5px;color:#8E8676;text-align:center;margin-top:18px;line-height:1.6;">You're on the Kaya waitlist · <a href="${unsubUrl}" style="color:#8E8676;">One-click unsubscribe</a></div>
</td></tr></table></body></html>`;

  const text = `Hi ${firstName},

When you joined the waitlist, we promised to write the moment Kaya was ready. It's ready.

Kaya is a German translator built for healthcare shifts — medical vocabulary, dialects, elderly speech, and handover language.

Open Kaya: https://kayacare.app/app/signup/

What you get:
  • Translator — voice + text, DE ↔ EN, medical-context aware
  • Practice mode — adaptive drills for shift vocabulary, unlimited, free
  • Patient sessions — optional, private to your device

30 free voice minutes/month. Founding member (€29 one-time) unlocks unlimited minutes.

Reply with anything — feedback, bugs. It reaches us directly.

— The Kaya team

---
Unsubscribe: ${unsubUrl}`;

  return { html, text };
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
