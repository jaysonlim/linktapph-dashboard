// Public, no auth required: a prospective client signs up themselves, uploads
// their GCash/Maya payment screenshot, and their account + page are created
// and go live immediately (auto-approved, per LinkTap PH's choice). The
// screenshot is still kept so the owner can spot-check it afterward in the
// admin page and shut a page off (see set-client-status.mjs) if one turns
// out to be fake.
//
// The build/deploy helpers below are a deliberate copy of the ones in
// publish.mjs, not a shared import -- Netlify's function bundler couldn't be
// verified from this environment to safely resolve a relative import to a
// file outside netlify/functions, so each function stays self-contained
// rather than risk a repeat of that failure.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const NETLIFY_TOKEN = process.env.NETLIFY_TOKEN;
const NETLIFY_SITE_ID = process.env.NETLIFY_SITE_ID;

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function buttons(c) {
  const show = new Set(c.show_buttons || []);
  const digits = (s = "") => s.replace(/[^0-9+]/g, "");
  const out = [];
  if (show.has("call") && c.phone) out.push(["tel:" + digits(c.phone), "Call us"]);
  if (show.has("sms") && c.phone) out.push(["sms:" + digits(c.phone), "Send a text"]);
  if (show.has("viber") && c.viber) out.push(["viber://chat?number=" + encodeURIComponent(digits(c.viber)), "Message on Viber"]);
  if (show.has("whatsapp") && c.whatsapp) out.push(["https://wa.me/" + digits(c.whatsapp).replace(/^\+/, ""), "Message on WhatsApp"]);
  if (show.has("instagram") && c.instagram) out.push([c.instagram, "Instagram"]);
  if (show.has("facebook") && c.facebook) out.push([c.facebook, "Facebook"]);
  if (show.has("messenger") && c.messenger) out.push([c.messenger, "Message on Messenger"]);
  if (show.has("tiktok") && c.tiktok) out.push([c.tiktok, "TikTok"]);
  if (show.has("linkedin") && c.linkedin) out.push([c.linkedin, "LinkedIn"]);
  if (show.has("website") && c.website) out.push([c.website, "Visit our website"]);
  if (show.has("store") && c.store_url) out.push([c.store_url, "Shop our store"]);
  if (show.has("review") && c.review_url) out.push([c.review_url, "Leave us a Google review"]);
  if (show.has("map") && c.map_url) out.push([c.map_url, "View on map"]);
  return out.map(([href, label]) => `<a class="pb" href="${esc(href)}">${esc(label)}</a>`).join("\n");
}

const vcardEscape = (s = "") => String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

function vcard(c) {
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${vcardEscape(c.name)}`, `ORG:${vcardEscape(c.name)}`];
  if (c.tagline) lines.push(`NOTE:${vcardEscape(c.tagline)}`);
  if (c.phone) lines.push(`TEL;TYPE=CELL,VOICE:${vcardEscape(c.phone)}`);
  if (c.email) lines.push(`EMAIL:${vcardEscape(c.email)}`);
  if (c.website) lines.push(`URL:${vcardEscape(c.website)}`);
  if (c.location) lines.push(`ADR;TYPE=WORK:;;${vcardEscape(c.location)};;;;`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

function clientPage(c) {
  const initials = (c.name || "").split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase();
  const vcardHref = `data:text/vcard;charset=utf-8;base64,${Buffer.from(vcard(c), "utf8").toString("base64")}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.name)} | Contact</title>
<style>body{margin:0;font-family:Inter,Arial,sans-serif;color:#0a0a0a}.wrap{max-width:440px;margin:0 auto;padding:40px 20px 56px;text-align:center}.logo{width:96px;height:96px;border-radius:50%;background:#000;color:#fff;display:grid;place-items:center;font:700 34px Poppins,Arial,sans-serif;margin:0 auto}h1{font:700 28px Poppins,Arial,sans-serif;margin:18px 0 4px}.tag{color:#5b5b63;margin:0 0 6px}.loc{color:#5b5b63;font-size:14px;margin:0 0 26px}.pb{display:block;padding:15px 18px;border-radius:999px;border:2px solid #000;text-decoration:none;color:#000;font:600 16px Poppins,Arial,sans-serif;margin:12px 0}.pb.solid{background:#000;color:#fff}.foot{margin-top:34px;font-size:12px;color:#9a9aa3}.foot a{color:inherit;text-decoration:none}</style></head>
<body><main class="wrap"><div class="logo">${esc(initials)}</div><h1>${esc(c.name)}</h1><p class="tag">${esc(c.tagline)}</p><p class="loc">${esc(c.location)}</p>
<a class="pb solid" href="${vcardHref}" target="_blank" rel="noopener">Save my contact</a>
${buttons(c)}
<p class="foot"><a href="/dashboard/">Powered by LinkTap PH</a></p></main></body></html>`;
}

async function getAllClients() {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?select=*`, { headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` } });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Could not read clients (HTTP ${r.status}): ${body.slice(0, 300)}`);
  }
  return r.json();
}

function buildFiles(clients) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const siteDir = join(root, "site");
  const publicSubdirs = ["dashboard", "admin", "signup"];
  const files = {};
  for (const name of readdirSync(siteDir)) {
    if (name.endsWith(".txt")) continue;
    files["/" + name] = readFileSync(join(siteDir, name));
  }
  for (const sub of publicSubdirs) {
    const dir = join(root, "public", sub);
    for (const name of readdirSync(dir)) {
      files[`/${sub}/${name}`] = readFileSync(join(dir, name));
    }
  }
  for (const c of clients) {
    if (!c.slug) continue;
    if (c.status === "suspended") continue;
    files[`/${c.slug}/index.html`] = Buffer.from(clientPage(c), "utf8");
  }
  return files;
}

async function deploy(files) {
  const digests = {};
  for (const [path, body] of Object.entries(files)) {
    digests[path] = createHash("sha1").update(body).digest("hex");
  }
  const d = await fetch(`https://api.netlify.com/api/v1/sites/${NETLIFY_SITE_ID}/deploys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${NETLIFY_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ files: digests }),
  });
  if (!d.ok) throw new Error("Netlify deploy failed: " + d.status);
  const deployInfo = await d.json();
  const needed = new Set(deployInfo.required || []);
  for (const [path, body] of Object.entries(files)) {
    if (!needed.has(digests[path])) continue;
    const u = await fetch(`https://api.netlify.com/api/v1/deploys/${deployInfo.id}/files${path}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${NETLIFY_TOKEN}`, "Content-Type": "application/octet-stream" },
      body,
    });
    if (!u.ok) throw new Error("Upload failed for " + path);
  }
  return deployInfo.id;
}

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
