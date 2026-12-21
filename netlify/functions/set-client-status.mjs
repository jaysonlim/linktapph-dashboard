// Admin-only: turn a client's page on or off. Used to spot-check self-service
// signups after the fact and shut one off if its payment screenshot turns
// out fake. Does not delete anything -- their login and row stay put, so
// turning it back on just works.
const SUPABASE_URL = process.env.SUPABASE_URL;
const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;

const ADMIN_EMAIL = "jaysonlim01@gmail.com";

async function getUser(token) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return r.json();
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (!SUPABASE_URL || !PUBLISHABLE || !SECRET) {
    return Response.json({ error: "Server is missing Supabase environment variables." }, { status: 500 });
  }

  const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const user = token ? await getUser(token) : null;
  if (!user?.email || user.email.toLowerCase() !== ADMIN_EMAIL) {
    return Response.json({ error: "Not authorized." }, { status: 403 });
  }

  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Bad request." }, { status: 400 }); }
  const id = String(body.id || "");
  const status = String(body.status || "");
  if (!id || !["active", "suspended"].includes(status)) {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ status }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return Response.json({ error: `Could not update status (HTTP ${r.status}): ${t.slice(0, 200)}` }, { status: 500 });
  }
  return Response.json({ ok: true });
};
