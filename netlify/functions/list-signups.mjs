// Admin-only: lists self-service signups (created_via = "signup") with a
// short-lived signed URL to each one's uploaded payment screenshot, so the
// owner can spot-check them after the fact. Accounts are auto-approved at
// signup -- this is review, not a gate.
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
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });

  if (!SUPABASE_URL || !PUBLISHABLE || !SECRET) {
    return Response.json({ error: "Server is missing Supabase environment variables." }, { status: 500 });
  }

  const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const user = token ? await getUser(token) : null;
  if (!user?.email || user.email.toLowerCase() !== ADMIN_EMAIL) {
    return Response.json({ error: "Not authorized." }, { status: 403 });
  }

  const r = await fetch(
    `${SUPABASE_URL}/rest/v1/clients?created_via=eq.signup&select=id,slug,name,status,payment_proof_path,phone,delivery_address&order=slug.asc`,
    { headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` } }
  );
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return Response.json({ error: `Could not load signups (HTTP ${r.status}): ${t.slice(0, 200)}` }, { status: 500 });
  }
  const rows = await r.json();

  const withUrls = await Promise.all(rows.map(async (row) => {
    if (!row.payment_proof_path) return { ...row, proofUrl: null };
    try {
      const signRes = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/payment-proofs/${row.payment_proof_path}`, {
        method: "POST",
        headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: 3600 }),
      });
      if (!signRes.ok) return { ...row, proofUrl: null };
      const signed = await signRes.json();
      return { ...row, proofUrl: signed.signedURL ? `${SUPABASE_URL}/storage/v1${signed.signedURL}` : null };
    } catch {
      return { ...row, proofUrl: null };
    }
  }));

  return Response.json({ ok: true, clients: withUrls });
};
