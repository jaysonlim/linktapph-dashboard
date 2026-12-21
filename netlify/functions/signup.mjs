// Public, no auth required: a prospective client signs up themselves, uploads
// their GCash/Maya payment screenshot, and their account + page are created
// and go live immediately (auto-approved, per LinkTap PH's choice). The
// screenshot is still kept so the owner can spot-check it afterward in the
// admin page and shut a page off (see set-client-status.mjs) if one turns
// out to be fake.
import { getAllClients, buildFiles, deploy } from "../lib/site-builder.mjs";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

function slugify(s) {
  return String(s || "").trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (!SUPABASE_URL || !SECRET) {
    return Response.json({ error: "Server is missing Supabase environment variables." }, { status: 500 });
  }

  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Bad request." }, { status: 400 }); }

  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  const name = String(body.name || "").trim();
  const slug = slugify(body.slug || body.name);
  const phone = String(body.phone || "").trim();
  const deliveryAddress = String(body.deliveryAddress || "").trim();
  const screenshotBase64 = String(body.screenshotBase64 || "");
  const screenshotMime = String(body.screenshotMime || "image/jpeg");

  if (!email || !password || !name || !slug) {
    return Response.json({ error: "Please fill in your name or business name, email and password." }, { status: 400 });
  }
  if (password.length < 6) {
    return Response.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }
  if (!phone || !deliveryAddress) {
    return Response.json({ error: "Please fill in your phone number and delivery address so we can ship your cards." }, { status: 400 });
  }
  if (!screenshotBase64) {
    return Response.json({ error: "Please attach your GCash or Maya payment screenshot." }, { status: 400 });
  }

  // Page address already taken?
  const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/clients?slug=eq.${encodeURIComponent(slug)}&select=id`, {
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
  });
  if (!checkRes.ok) {
    const t = await checkRes.text().catch(() => "");
    return Response.json({ error: `Could not check the page address (HTTP ${checkRes.status}): ${t.slice(0, 200)}` }, { status: 500 });
  }
  const existing = await checkRes.json().catch(() => []);
  if (existing.length) {
    return Response.json({ error: `The page address "${slug}" is already taken. Try a different business name.` }, { status: 400 });
  }

  // Create the login.
  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    return Response.json({ error: "Could not create your login: " + (created.msg || created.message || `HTTP ${createRes.status}`) }, { status: 400 });
  }
  const newId = created.id;

  // Upload the payment screenshot. Best-effort: a failed upload shouldn't
  // block the signup, since the account is auto-approved either way -- it
  // just means there's nothing to review later for this one.
  let proofPath = "";
  try {
    const ext = screenshotMime.includes("png") ? "png" : "jpg";
    proofPath = `${slug}-${Date.now()}.${ext}`;
    const bytes = Buffer.from(screenshotBase64, "base64");
    const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/payment-proofs/${proofPath}`, {
      method: "POST",
      headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": screenshotMime },
      body: bytes,
    });
    if (!uploadRes.ok) {
      console.error("[signup] payment proof upload failed", await uploadRes.text().catch(() => ""));
      proofPath = "";
    }
  } catch (err) {
    console.error("[signup] payment proof upload threw", err);
    proofPath = "";
  }

  const rowRes = await fetch(`${SUPABASE_URL}/rest/v1/clients`, {
    method: "POST",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ id: newId, slug, name, phone, delivery_address: deliveryAddress, status: "active", payment_proof_path: proofPath, created_via: "signup" }),
  });
  if (!rowRes.ok) {
    const t = await rowRes.text().catch(() => "");
    return Response.json({ error: `Your login was created, but saving your page failed (HTTP ${rowRes.status}): ${t.slice(0, 200)}. Message LinkTap PH on Instagram with your email so we can fix it.` }, { status: 500 });
  }

  // The row alone doesn't make the page live -- the static site only
  // reflects whatever was last deployed. Without this, a self-signup's page
  // wouldn't actually exist until they happened to open the dashboard and
  // hit "Save and publish" themselves, despite being told it's live now.
  let published = true;
  try {
    const clients = await getAllClients();
    await deploy(buildFiles(clients));
  } catch (err) {
    console.error("[signup] auto-publish failed", err);
    published = false;
  }

  return Response.json({
    ok: true,
    slug,
    published,
    warning: published ? undefined : "Account created, but the page may take a few minutes to appear -- opening the dashboard and saving once will publish it right away.",
  });
};
