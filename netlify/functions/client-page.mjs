// Public, no auth: renders a client's contact page on the fly from their
// current Supabase row, instead of it being a static file that only updates
// when something calls the old "publish" deploy. This is what makes a
// client's edit (or the admin's "Turn page off") take effect immediately,
// with no Netlify deploy and no Netlify build-credit cost per edit.
//
// Routed here by the "/:slug/" redirect in netlify.toml (force = true), which
// is listed after explicit passthrough rules for /dashboard/, /admin/ and
// /signup/ so those always win first and are never shadowed by this.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Default order, used for any client who hasn't dragged their own order yet
// (button_order is null/empty on older rows -- the migration backfills it,
// but this stays as a safety net too).
const DEFAULT_BUTTON_ORDER = ["call", "sms", "viber", "whatsapp", "instagram", "facebook", "messenger", "tiktok", "linkedin", "website", "store", "review", "map"];

function buttons(c) {
  const show = new Set(c.show_buttons || []);
  const digits = (s = "") => s.replace(/[^0-9+]/g, "");
  // key -> [href, label], computed lazily since most won't have a value set.
  const hrefLabel = {
    call: () => c.phone && ["tel:" + digits(c.phone), "Call us"],
    sms: () => c.phone && ["sms:" + digits(c.phone), "Send a text"],
    viber: () => c.viber && ["viber://chat?number=" + encodeURIComponent(digits(c.viber)), "Message on Viber"],
    whatsapp: () => c.whatsapp && ["https://wa.me/" + digits(c.whatsapp).replace(/^\+/, ""), "Message on WhatsApp"],
    instagram: () => c.instagram && [c.instagram, "Instagram"],
    facebook: () => c.facebook && [c.facebook, "Facebook"],
    messenger: () => c.messenger && [c.messenger, "Message on Messenger"],
    tiktok: () => c.tiktok && [c.tiktok, "TikTok"],
    linkedin: () => c.linkedin && [c.linkedin, "LinkedIn"],
    website: () => c.website && [c.website, "Visit our website"],
    store: () => c.store_url && [c.store_url, "Shop our store"],
    review: () => c.review_url && [c.review_url, "Leave us a Google review"],
    map: () => c.map_url && [c.map_url, "View on map"],
  };
  // The client's own saved order, plus any key it's somehow missing (a new
  // button type added later, or a row saved before this existed) tacked on
  // at the end in the default order, so nothing silently disappears.
  const saved = Array.isArray(c.button_order) && c.button_order.length ? c.button_order : DEFAULT_BUTTON_ORDER;
  const order = [...saved, ...DEFAULT_BUTTON_ORDER.filter((k) => !saved.includes(k))];

  const out = [];
  for (const key of order) {
    if (!show.has(key)) continue;
    const pair = hrefLabel[key] && hrefLabel[key]();
    if (pair) out.push(pair);
  }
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

// Public, no-auth Supabase values -- the same ones already hardcoded into
// signup/index.html and dashboard/index.html. Safe to embed: these are the
// publishable client keys, not the server secret.
const PUBLIC_SUPABASE_URL = "https://bdjbhefcqwgbzlfrysoq.supabase.co";
const PUBLIC_SUPABASE_KEY = "sb_publishable_qSICx0DcOpQVeorHaL-CZg_fTQ4I_pl";

function clientPage(c) {
  const initials = (c.name || "").split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase();
  const vcardHref = `data:text/vcard;charset=utf-8;base64,${Buffer.from(vcard(c), "utf8").toString("base64")}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.name)} | Contact</title>
<style>body{margin:0;font-family:Inter,Arial,sans-serif;color:#0a0a0a}.wrap{max-width:440px;margin:0 auto;padding:40px 20px 56px;text-align:center}.logo{width:96px;height:96px;border-radius:50%;background:#000;color:#fff;display:grid;place-items:center;font:700 34px Poppins,Arial,sans-serif;margin:0 auto}h1{font:700 28px Poppins,Arial,sans-serif;margin:18px 0 4px}.tag{color:#5b5b63;margin:0 0 6px}.loc{color:#5b5b63;font-size:14px;margin:0 0 26px}.pb{display:block;padding:15px 18px;border-radius:999px;border:2px solid #000;text-decoration:none;color:#000;font:600 16px Poppins,Arial,sans-serif;margin:12px 0}.pb.solid{background:#000;color:#fff}.foot{margin-top:34px;font-size:12px;color:#9a9aa3}.foot a{color:inherit;text-decoration:none}</style></head>
<body><main class="wrap"><div class="logo">${esc(initials)}</div><h1>${esc(c.name)}</h1><p class="tag">${esc(c.tagline)}</p><p class="loc">${esc(c.location)}</p>
<a class="pb solid" href="${vcardHref}" target="_blank" rel="noopener">Save my contact</a>
${buttons(c)}
<p class="foot" id="editLink" style="display:none"><a href="/dashboard/" style="color:#0a0a0a;font-weight:700;text-decoration:underline">Edit my dashboard</a></p>
<p class="foot">Powered by <a href="https://instagram.com/linktapph" target="_blank" rel="noopener" style="color:#0a0a0a;font-weight:700;text-decoration:underline">LinkTap PH</a></p></main>
<script type="module">
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.0/+esm";
const sb = createClient(${JSON.stringify(PUBLIC_SUPABASE_URL)}, ${JSON.stringify(PUBLIC_SUPABASE_KEY)}, { auth: { lock: async (_n, _a, fn) => fn() } });
// Only the page's own owner, logged in on this device, sees the edit link --
// anyone else who opens this same URL (a customer who got the link) sees
// nothing extra, since their browser has no session or a different one.
sb.auth.getSession().then(({ data }) => {
  const uid = data && data.session && data.session.user && data.session.user.id;
  if (uid && uid === ${JSON.stringify(c.id || "")}) {
    const link = document.getElementById("editLink");
    if (link) link.style.display = "block";
  }
}).catch(() => {});
</script>
</body></html>`;
}

function notFoundPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | LinkTap PH</title>
<style>body{margin:0;font-family:Inter,Arial,sans-serif;color:#0a0a0a}.wrap{max-width:440px;margin:60px auto;padding:0 20px;text-align:center}h1{font:700 22px Poppins,Arial,sans-serif}p{color:#5b5b63}</style></head>
<body><div class="wrap"><h1>This page isn't available.</h1><p>The link may be mistyped, or this page has been turned off. Contact LinkTap PH on Instagram if you think this is a mistake.</p></div></body></html>`;
}

export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(req.url);

  // The redirect in netlify.toml passes the slug as the last path segment
  // (e.g. /.netlify/functions/client-page/sample-business), since that's a
  // more universally-supported Netlify redirect pattern than substituting a
  // placeholder into a query string. Still accept ?slug= too, in case that
  // ever changes, so neither shape silently breaks the other.
  let slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
  if (!slug) {
    const parts = url.pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1] || "";
    if (last && last !== "client-page") slug = decodeURIComponent(last).trim().toLowerCase();
  }
  console.log("[client-page] request", { pathname: url.pathname, search: url.search, resolvedSlug: slug });

  if (!slug || !SUPABASE_URL || !SECRET) {
    return new Response(notFoundPage(), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }

  const fields = "id,name,tagline,location,phone,email,viber,whatsapp,instagram,facebook,messenger,tiktok,linkedin,website,store_url,review_url,map_url,show_buttons,button_order,status";
  const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?slug=eq.${encodeURIComponent(slug)}&select=${fields}&limit=1`, {
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    console.error("[client-page] Supabase lookup failed", r.status, t.slice(0, 300));
    return new Response("Could not load this page right now. Please try again in a moment.", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  const rows = await r.json().catch(() => []);
  const c = rows[0];
  console.log("[client-page] lookup result", { slug, found: !!c, status: c && c.status });
  if (!c || c.status === "suspended") {
    return new Response(notFoundPage(), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }

  return new Response(clientPage(c), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
};
