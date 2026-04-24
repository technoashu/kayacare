// Kaya welcome email — fired once per user on first successful translation.
// CAS pattern: we claim the email slot first (PATCH welcome_email_sent_at =
// now() WHERE welcome_email_sent_at IS NULL), and only send if we won the
// race. Missed email < duplicate email if Resend fails after the claim.
//
// Called from mark-first-use.js when the first_use_at transition happens.

const SUPABASE_URL   = process.env.SUPABASE_URL;
const SERVICE_KEY    = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;

const FROM_ADDRESS = 'Kaya <hello@kayacare.app>';

export async function sendWelcomeEmail(authUserId) {
  if (!SUPABASE_URL || !SERVICE_KEY || !RESEND_API_KEY) return;
  if (!authUserId) return;

  try {
    // 1) Fetch user profile (email + display_name) to personalize + decide.
    const userRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(authUserId)}&select=email,display_name,welcome_email_sent_at`,
      { headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` } }
    );
    if (!userRes.ok) return;
    const rows = await userRes.json().catch(() => []);
    const user = rows?.[0];
    if (!user?.email) return;
    if (user.welcome_email_sent_at) return; // already sent

    // 2) Claim the slot (CAS): update WHERE welcome_email_sent_at IS NULL.
    //    prefer=return=representation tells us whether the row actually matched.
    const claimRes = await fetch(
      `${SUPABASE_URL}/rest/v1/users?auth_user_id=eq.${encodeURIComponent(authUserId)}&welcome_email_sent_at=is.null`,
      {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          authorization: `Bearer ${SERVICE_KEY}`,
          'content-type': 'application/json',
          prefer: 'return=representation',
        },
        body: JSON.stringify({ welcome_email_sent_at: new Date().toISOString() }),
      }
    );
    if (!claimRes.ok) return;
    const claimed = await claimRes.json().catch(() => []);
    if (!Array.isArray(claimed) || claimed.length === 0) return; // lost the race

    // 3) Send the email via Resend.
    const name = (user.display_name || '').trim();
    const greeting = name ? `Hi ${name},` : 'Hi there,';

    const html = buildHtml(greeting);
    const text = buildText(greeting);

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: [user.email],
        subject: "You're in — welcome to Kaya",
        html,
        text,
      }),
    });
    // Fire and forget — Resend response intentionally not awaited for error
    // handling; claim already recorded. If Resend is down, user misses the
    // email but doesn't get dupes on retry.
  } catch (err) {
    console.error('sendWelcomeEmail failed (non-fatal)', err?.message);
  }
}

// -------- email bodies --------

function buildText(greeting) {
  return `${greeting}

You just did your first translation with Kaya — welcome.

Three things to try while you're here:
  • Translator (voice + text, DE ↔ EN): https://kayacare.app/app/translator/
  • Practice mode (unlimited, free): https://kayacare.app/app/practice/
  • Start a patient session (optional): https://kayacare.app/app/consent/

You get 30 free voice minutes per month. The founding-member plan (€29 one-time) unlocks unlimited minutes + every paid feature we ship: https://kayacare.app/pricing.html

Reply to this email with any feedback, bugs, or requests — it reaches us directly.

— The Kaya team`;
}

function buildHtml(greeting) {
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#F5F0E6;font-family:'Plus Jakarta Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#2A2A28;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F5F0E6;"><tr><td align="center" style="padding:40px 20px;">
  <table width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FBFAF5;border-radius:20px;padding:36px 36px 32px;">
    <tr><td style="padding-bottom:22px;">
      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#6E8E63;vertical-align:middle;margin-right:10px;"></span>
      <span style="font-weight:800;font-size:19px;letter-spacing:-0.02em;color:#2A2A28;vertical-align:middle;">Kaya</span>
    </td></tr>
    <tr><td style="font-size:15.5px;line-height:1.6;color:#2A2A28;padding-bottom:16px;">${esc(greeting)}</td></tr>
    <tr><td style="font-size:15.5px;line-height:1.65;color:#2A2A28;padding-bottom:18px;">You just did your first translation with Kaya — welcome. Here's what's on the other side of this email.</td></tr>

    <tr><td style="padding:0 0 18px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
        <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Translator</strong> — voice + text, DE ⇄ EN<br/><a href="https://kayacare.app/app/translator/" style="color:#4C6445;font-size:13px;">kayacare.app/app/translator/</a></td></tr>
        <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Practice mode</strong> — unlimited, free<br/><a href="https://kayacare.app/app/practice/" style="color:#4C6445;font-size:13px;">kayacare.app/app/practice/</a></td></tr>
        <tr><td style="padding:4px 0;font-size:14.5px;"><strong style="color:#4C6445;">Patient sessions</strong> — optional, private to your device<br/><a href="https://kayacare.app/app/consent/" style="color:#4C6445;font-size:13px;">kayacare.app/app/consent/</a></td></tr>
      </table>
    </td></tr>

    <tr><td style="font-size:14px;line-height:1.6;color:#5A4E42;padding:14px 16px;background:#F5F0E6;border-radius:10px;">You have <strong style="color:#2A2A28;">30 free voice minutes</strong> per month. Founding-member (€29 one-time) unlocks unlimited minutes and every paid feature we ship. <a href="https://kayacare.app/pricing.html" style="color:#4C6445;font-weight:600;">See pricing</a>.</td></tr>

    <tr><td style="font-size:14px;line-height:1.6;color:#2A2A28;padding:22px 0 0;">Reply to this email with feedback, bugs, or requests — it reaches us directly.</td></tr>
    <tr><td style="font-size:13.5px;color:#2A2A28;padding:18px 0 0;">— The Kaya team</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
