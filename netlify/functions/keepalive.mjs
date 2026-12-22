// Scheduled function (see the matching [functions."keepalive"] block in
// netlify.toml) that runs automatically once a day. Its only job is to make
// one tiny request to Supabase so the free-tier project sees regular
// activity and never pauses itself for inactivity -- which is what was
// making the first login or save after a quiet spell slow (the database has
// to "wake up" first). This costs nothing extra: Netlify's scheduled
// functions and Supabase's free-tier request quota both have plenty of
// headroom for one request a day.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

export default async () => {
  if (!SUPABASE_URL || !SECRET) {
    console.error("[keepalive] missing SUPABASE_URL or SUPABASE_SECRET_KEY");
    return new Response("Missing config", { status: 500 });
  }
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?select=id&limit=1`, {
      headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
    });
    console.log("[keepalive] ping status", r.status);
    return new Response("ok");
  } catch (err) {
    console.error("[keepalive] ping failed", err);
    return new Response("ping failed", { status: 500 });
  }
};

export const config = {
  schedule: "@daily",
};
