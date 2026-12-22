import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SUPABASE_URL = process.env.SUPABASE_URL;
const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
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
  // "Save my contact" (below) is the solid, primary button now, so the rest stay outlined.
  return out.map(([href, label]) => `<a class="pb" href="${esc(href)}">${esc(label)}</a>`).join("\n");
}

// RFC 6350 requires backslash, comma, semicolon and newline to be escaped inside a field value.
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
  // No "download" attribute on purpose: on iOS Safari that forces a raw file
  // save instead of the "Add Contact" preview; leaving it off lets both iOS
  // and Android hand the vCard straight to the phone's own contacts app.
  //
  // target="_blank" here is also deliberate, unlike the dashboard's own links:
  // when this page is opened inside a stripped-down "installed app" webview
  // (e.g. the owner tapping "View my live page" from inside their installed
  // dashboard), that shell can't process a data: URI vCard at all and the tap
  // does nothing. Forcing it into a full browser tab makes the Add Contact
  // sheet work everywhere, including the normal case of a customer who scans
  // the NFC card or QR code straight into Safari/Chrome.
  const vcardHref = `data:text/vcard;charset=utf-8;base64,${Buffer.from(vcard(c), "utf8").toString("base64")}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.name)} | Contact</title>
<style>body{margin:0;font-family:Inter,Arial,sans-serif;color:#0a0a0a}.wrap{max-width:440px;margin:0 auto;padding:40px 20px 56px;text-align:center}.logo{width:96px;height:96px;border-radius:50%;background:#000;color:#fff;display:grid;place-items:center;font:700 34px Poppins,Arial,sans-serif;margin:0 auto}h1{font:700 28px Poppins,Arial,sans-serif;margin:18px 0 4px}.tag{color:#5b5b63;margin:0 0 6px}.loc{color:#5b5b63;font-size:14px;margin:0 0 26px}.pb{display:block;padding:15px 18px;border-radius:999px;border:2px solid #000;text-decoration:none;color:#000;font:600 16px Poppins,Arial,sans-serif;margin:12px 0}.pb.solid{background:#000;color:#fff}.foot{margin-top:34px;font-size:12px;color:#9a9aa3}.foot a{color:inherit;text-decoration:none}</style></head>
<body><main class="wrap"><div class="logo">${esc(initials)}</div><h1>${esc(c.name)}</h1><p class="tag">${esc(c.tagline)}</p><p class="loc">${esc(c.location)}</p>
<a class="pb solid" href="${vcardHref}" target="_blank" rel="noopener">Save my contact</a>
${buttons(c)}
<p class="foot"><a href="/dashboard/">Powered by LinkTap PH</a></p></main></body></html>`;
}

async function getUser(token) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return r.json();
}

async function getAllClients() {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?select=*`, { headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` } });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Could not read clients (HTTP ${r.status}): ${body.slice(0, 300)}`);
  }
  return r.json();
}

// Build the files to publish: the LinkTap main page at /, the client dashboard at
// /dashboard/, the admin page at /admin/, the signup page at /signup/, each client at
// /<slug>/. This function creates its own deploy that replaces the whole live site, so
// it must include EVERY path that should still exist afterward, not just what changed.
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
    // A suspended client's page is taken down even if their row still has
    // content saved -- used to shut off a self-service signup after the
    // fact if its payment screenshot turns out fake.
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

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const user = token ? await getUser(token) : null;
  if (!user?.id) return Response.json({ error: "Please log in again." }, { status: 401 });
  const missing = [
    !SUPABASE_URL && "SUPABASE_URL",
    !PUBLISHABLE && "SUPABASE_PUBLISHABLE_KEY",
    !SECRET && "SUPABASE_SECRET_KEY",
    !NETLIFY_TOKEN && "NETLIFY_TOKEN",
    !NETLIFY_SITE_ID && "NETLIFY_SITE_ID",
  ].filter(Boolean);
  if (missing.length) return Response.json({ error: "Missing environment variable(s): " + missing.join(", ") }, { status: 500 });
  try {
    const clients = await getAllClients();
    const deployId = await deploy(buildFiles(clients));
    return Response.json({ ok: true, deploy: deployId });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
};
