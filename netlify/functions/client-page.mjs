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

  const fields = "name,tagline,location,phone,email,viber,whatsapp,instagram,facebook,messenger,tiktok,linkedin,website,store_url,review_url,map_url,show_buttons,status";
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
