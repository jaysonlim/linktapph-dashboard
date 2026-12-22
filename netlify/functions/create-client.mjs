// Admin-only: creates a new client's login and their row in the clients table in
// one step. Called from public/admin/index.html. Only the LinkTap PH admin
// account (ADMIN_EMAIL below) is allowed to call this.
const SUPABASE_URL = process.env.SUPABASE_URL;
const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;

const ADMIN_EMAIL = "jaysonlim01@gmail.com";

// Reserved app paths -- a client slug can never collide with these, since
// the dashboard/admin/signup passthrough redirects in netlify.toml always
// win first, which would leave a client with this slug permanently
// unreachable at their own page.
const RESERVED_SLUGS = new Set(["dashboard", "admin", "signup"]);

async function getUser(token) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return r.json();
}

function slugify(s) {
  return String(s || "").trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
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

  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  const name = String(body.name || "").trim();
  const slug = slugify(body.slug || body.name);

  if (!email || !password || !name || !slug) {
    return Response.json({ error: "Please fill in email, password, and business name." }, { status: 400 });
  }
  if (password.length < 6) {
    return Response.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }
  if (RESERVED_SLUGS.has(slug)) {
    return Response.json({ error: `"${slug}" isn't available as a page address. Try adding their city or a word to it.` }, { status: 400 });
  }

  // Slug already taken?
  const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/clients?slug=eq.${encodeURIComponent(slug)}&select=id`, {
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
  });
  if (!checkRes.ok) {
    const t = await checkRes.text().catch(() => "");
    return Response.json({ error: `Could not check the slug (HTTP ${checkRes.status}): ${t.slice(0, 200)}` }, { status: 500 });
  }
  const existing = await checkRes.json().catch(() => []);
  if (existing.length) {
    return Response.json({ error: `The page address "${slug}" is already taken. Try a different business name, or add their city.` }, { status: 400 });
  }

  // Create the login.
  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    return Response.json({ error: "Could not create their login: " + (created.msg || created.message || `HTTP ${createRes.status}`) }, { status: 400 });
  }
  const newId = created.id;

  // Create their clients row.
  const rowRes = await fetch(`${SUPABASE_URL}/rest/v1/clients`, {
    method: "POST",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ id: newId, slug, name }),
  });
  if (!rowRes.ok) {
    const t = await rowRes.text().catch(() => "");
    return Response.json({ error: `Login was created, but their page row failed (HTTP ${rowRes.status}): ${t.slice(0, 200)}. Their email/password still work -- add their row by hand in Supabase, id = ${newId}.` }, { status: 500 });
  }

  return Response.json({ ok: true, slug });
};
