// Vercel Edge Function — Kaya waitlist unsubscribe handler.
// Reads ?token=<uuid>, sets unsubscribed_at on the matching row,
// returns a friendly HTML confirmation page.

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default async function handler(req) {
  const url = new URL(req.url);
  const token = (url.searchParams.get('token') || '').trim();

  // basic shape check — UUIDs are 36 chars; anything else is clearly bogus
  if (!token || token.length < 8 || token.length > 64 || !/^[A-Za-z0-9-]+$/.test(token)) {
    return htmlPage('Invalid unsubscribe link', `
      <p>This unsubscribe link doesn't look right. If you meant to unsubscribe,
      just reply to the confirmation email with "stop" and I'll remove you manually.</p>
      <p style="margin-top:18px;font-size:13.5px;color:#8E8676;">— Kaya</p>
    `, 400);
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return htmlPage('Server error', `<p>Something's off on our side. Please email <a href="mailto:hello@kayacare.app">hello@kayacare.app</a> and we'll remove you manually.</p>`, 500);
  }

  // Update the row: set unsubscribed_at if the token matches and it isn't already set.
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/waitlist?unsubscribe_token=eq.${encodeURIComponent(token)}`,
    {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'apikey': SUPABASE_KEY,
        'authorization': `Bearer ${SUPABASE_KEY}`,
        'prefer': 'return=representation',
      },
      body: JSON.stringify({ unsubscribed_at: new Date().toISOString() }),
    }
  );

  if (!res.ok) {
    return htmlPage('Couldn\'t process', `<p>We couldn't process your unsubscribe just now. Please email <a href="mailto:hello@kayacare.app">hello@kayacare.app</a> and we'll remove you manually.</p>`, 500);
  }

  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) {
    return htmlPage('Link expired or invalid', `
      <p>This unsubscribe link doesn't match anyone on our list. You might already be unsubscribed — or this link was for a different email.</p>
      <p style="margin-top:14px;">If you'd like to make sure, email <a href="mailto:hello@kayacare.app">hello@kayacare.app</a> and I'll handle it.</p>
    `, 404);
  }

  // Success.
  return htmlPage('You\'re unsubscribed', `
    <p>No more emails from Kaya — promise. Your signup row is kept on file (GDPR: right to be forgotten on request), but we won't reach out again.</p>
    <p style="margin-top:18px;">If this was a mistake, just reply to any past email from <strong>hello@kayacare.app</strong> and I'll put you back on.</p>
    <p style="margin-top:24px;font-size:13.5px;color:#8E8676;">— Kaya</p>
  `);
}

function htmlPage(title, bodyHtml, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Kaya</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  html,body{margin:0;padding:0;}
  body{background:#EEE9DF;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,sans-serif;color:#2A2A28;-webkit-font-smoothing:antialiased;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;}
  .card{max-width:520px;background:#FBFAF5;border-radius:20px;padding:44px 40px;box-shadow:0 30px 60px -40px rgba(40,30,20,0.18);}
  .brand{display:inline-flex;align-items:center;gap:12px;margin-bottom:26px;}
  .dot{width:12px;height:12px;border-radius:50%;background:#6E8E63;box-shadow:0 0 0 4px rgba(110,142,99,0.18);}
  .brand-name{font-weight:800;font-size:20px;letter-spacing:-0.02em;color:#2A2A28;}
  h1{font-size:28px;font-weight:700;letter-spacing:-0.028em;line-height:1.1;margin:0 0 18px;color:#2A2A28;}
  p{font-size:15.5px;line-height:1.65;color:#2A2A28;margin:0 0 16px;}
  a{color:#4C6445;text-decoration:underline;}
  a:hover{color:#2A2A28;}
  .back{margin-top:32px;display:inline-block;font-size:13.5px;font-weight:600;color:#4C6445;text-decoration:none;border-bottom:1px solid #4C6445;padding-bottom:2px;}
</style>
</head>
<body>
<div class="card">
  <div class="brand"><span class="dot"></span><span class="brand-name">Kaya</span></div>
  <h1>${title}.</h1>
  ${bodyHtml}
  <a class="back" href="https://kayacare.app">← Back to kayacare.app</a>
</div>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}
