// Vercel Edge Function — Kaya waitlist signup handler.
// Validates → inserts into Supabase (EU) → sends confirmation email via Resend.

export const config = { runtime: 'edge' };

const SUPABASE_URL  = process.env.SUPABASE_URL;
const SUPABASE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_KEY    = process.env.RESEND_API_KEY;

const EMAIL_FROM    = 'Kaya <hello@kayacare.app>';
const EMAIL_SUBJECT = "You're on the Kaya waitlist";
const UNSUB_ADDR    = 'hello@kayacare.app';

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!SUPABASE_URL || !SUPABASE_KEY) return json(500, { error: 'server_misconfigured' });

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'invalid_json' }); }

  // Honeypot
  if (body.website) return json(200, { ok: true, bot: true });

  // Validation
  if (!body.consent) return json(400, { error: 'consent_required' });
  if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 120) {
    return json(400, { error: 'invalid_name' });
  }
  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    return json(400, { error: 'invalid_email' });
  }
  if (typeof body.phone !== 'string' || body.phone.trim().length < 4 || body.phone.length > 40) {
    return json(400, { error: 'invalid_phone' });
  }
  if (typeof body.phone_country !== 'string' || body.phone_country.length < 2 || body.phone_country.length > 4) {
    return json(400, { error: 'invalid_phone_country' });
  }
  if (typeof body.language !== 'string' || body.language.length < 2 || body.language.length > 40) {
    return json(400, { error: 'invalid_language' });
  }

  const trunc = (s, n) => (typeof s === 'string' ? s.slice(0, n) : s);
  const name     = body.name.trim();
  const email    = body.email.trim().toLowerCase();
  const language = body.language;
  const hopes    = body.hopes ? trunc(String(body.hopes).trim(), 2000) : null;

  const payload = {
    name,
    email,
    phone: body.phone.trim(),
    phone_country: body.phone_country.trim(),
    language,
    hopes,
    consent: true,
    ip_hash: await ipHash(req),
    user_agent: trunc(req.headers.get('user-agent') || '', 400),
    source: 'waitlist-form',
  };

  // Insert into Supabase. return=representation so we get back the row
  // including the auto-generated unsubscribe_token.
  const res = await fetch(`${SUPABASE_URL}/rest/v1/waitlist`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'apikey': SUPABASE_KEY,
      'authorization': `Bearer ${SUPABASE_KEY}`,
      'prefer': 'return=representation',
    },
    body: JSON.stringify(payload),
  });

  if (res.status === 409) {
    // Duplicate email — don't re-send confirmation, but treat as success to the user.
    return json(200, { ok: true, duplicate: true });
  }
  if (!res.ok) {
    console.error('supabase insert failed', res.status, await res.text().catch(() => ''));
    return json(502, { error: 'upstream_error' });
  }

  // Pull unsubscribe_token out of the inserted row for the email link.
  let unsubscribeToken = null;
  try {
    const rows = await res.json();
    unsubscribeToken = Array.isArray(rows) && rows[0] ? rows[0].unsubscribe_token : null;
  } catch {
    // fallthrough — email will go without unsubscribe link
  }

  // Send confirmation email. Failure here should NOT fail the signup —
  // the user is already in the database. Just log it.
  if (RESEND_KEY) {
    try {
      await sendConfirmation({ name, email, language, hopes, unsubscribeToken });
    } catch (err) {
      console.error('confirmation email failed', String(err));
    }
  }

  return json(200, { ok: true });
}

async function sendConfirmation({ name, email, language, hopes, unsubscribeToken }) {
  const firstName = name.split(/\s+/)[0];
  const unsubscribeUrl = unsubscribeToken
    ? `https://kayacare.app/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
    : `mailto:${UNSUB_ADDR}?subject=unsubscribe`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'authorization': `Bearer ${RESEND_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      subject: EMAIL_SUBJECT,
      text: textBody({ firstName, language, hopes, unsubscribeUrl }),
      html: htmlBody({ firstName, language, hopes, unsubscribeUrl }),
      headers: {
        // List-Unsubscribe header — one-click unsub in Gmail
        'List-Unsubscribe': `<${unsubscribeUrl}>, <mailto:${UNSUB_ADDR}?subject=unsubscribe>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`resend ${res.status}: ${err}`);
  }
}

function textBody({ firstName, language, hopes, unsubscribeUrl }) {
  const hopesBlock = hopes
    ? `\nYou mentioned:\n\n  "${hopes}"\n\nThank you for sharing that — we'll look into it as we\nbuild Kaya.\n`
    : '';
  return `Hi ${firstName},

You're on the Kaya waitlist — thank you for trusting us with this.

Kaya is built to help caregivers communicate clearly in real
care situations — handovers, daily routines, and moments
where language gaps can affect care.
${hopesBlock}
If you're curious, you can take a look here:
👉 https://kayacare.app

Kaya will be available from 1st July 2026 — you'll receive
your access link by email.

— The Kaya team

---
You signed up at kayacare.app. Unsubscribe: ${unsubscribeUrl}`;
}

function htmlBody({ firstName, language, hopes, unsubscribeUrl }) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = esc(firstName);
  const hopesBlock = hopes
    ? `
        <tr><td style="font-size:15px;line-height:1.6;color:#5A4E42;padding:4px 0 10px;">You mentioned:</td></tr>
        <tr><td style="padding-bottom:14px;">
          <div style="border-left:3px solid #E89179;padding:2px 0 2px 14px;color:#2A2A28;font-style:italic;font-size:15px;line-height:1.55;">&ldquo;${esc(hopes)}&rdquo;</div>
        </td></tr>
        <tr><td style="font-size:15px;line-height:1.6;color:#5A4E42;padding-bottom:18px;">Thank you for sharing that — we'll look into it as we build Kaya.</td></tr>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>You're on the Kaya waitlist</title>
</head>
<body style="margin:0;padding:0;background:#F5F0E6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#2A2A28;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F5F0E6;">
  <tr>
    <td align="center" style="padding:40px 20px;">
      <table width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FBFAF5;border-radius:20px;padding:36px 36px 32px;">

        <tr><td style="padding-bottom:22px;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#6E8E63;vertical-align:middle;margin-right:10px;"></span>
          <span style="font-weight:800;font-size:19px;letter-spacing:-0.02em;color:#2A2A28;vertical-align:middle;">Kaya</span>
        </td></tr>

        <tr><td style="font-size:15.5px;line-height:1.6;color:#2A2A28;padding-bottom:16px;">Hi ${n},</td></tr>

        <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:16px;">
          You're on the Kaya waitlist — thank you for trusting us with this.
        </td></tr>

        <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:20px;">
          Kaya is built to help caregivers communicate clearly in real care situations — handovers, daily routines, and moments where language gaps can affect care.
        </td></tr>

        ${hopesBlock}

        <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:10px;">
          If you're curious, you can take a look here:
        </td></tr>
        <tr><td style="padding-bottom:18px;">
          <a href="https://kayacare.app" style="display:inline-block;background:#6E8E63;color:#FBFAF5;text-decoration:none;font-weight:600;font-size:14.5px;padding:11px 20px;border-radius:999px;">👉&nbsp; Visit Kaya</a>
        </td></tr>

        <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:8px;">
          Kaya will be available from <strong>1 July 2026</strong> — you'll receive your access link by email.
        </td></tr>

        <tr><td style="font-size:14.5px;color:#2A2A28;line-height:1.55;padding:22px 0 0;border-top:1px solid rgba(42,42,40,0.08);margin-top:8px;">
          — The Kaya team<br>
          <span style="color:#8E8676;font-size:12.5px;">Building Kaya</span>
        </td></tr>

      </table>
      <div style="font-size:11.5px;color:#8E8676;text-align:center;margin-top:18px;line-height:1.6;">
        You signed up at <a href="https://kayacare.app" style="color:#8E8676;">kayacare.app</a> · <a href="${unsubscribeUrl}" style="color:#8E8676;">One-click unsubscribe</a>
      </div>
    </td>
  </tr>
</table>
</body>
</html>`;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function ipHash(req) {
  const raw = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '')
    .split(',')[0].trim();
  if (!raw) return null;
  const data = new TextEncoder().encode(raw + ':kaya-ip-salt-v1');
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
