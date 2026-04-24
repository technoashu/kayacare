// Vercel Edge Function — returns public runtime config for the frontend.
// The Supabase anon key is a "publishable" key designed to be exposed to
// the browser — it only works in combination with row-level security rules.
// We serve it through this endpoint (rather than hardcoding in HTML) so
// the value stays in Vercel env and out of git.

export const config = { runtime: 'edge' };

export default async function handler() {
  const supabaseUrl     = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({ error: 'server_misconfigured' }),
      { status: 500, headers: { 'content-type': 'application/json' } }
    );
  }

  return new Response(
    JSON.stringify({ supabaseUrl, supabaseAnonKey }),
    {
      status: 200,
      headers: {
        'content-type': 'application/json',
        // Cache for a minute — config rarely changes, saves round-trips.
        'cache-control': 'public, max-age=60',
      },
    }
  );
}
