// Serves a client's contact card as a real .vcf file download, instead of
// the old data:text/vcard link embedded straight in the page. On iPhone,
// Safari only shows the "Add Contact" sheet for a data: URI vcard when the
// link does a plain same-tab navigation -- opened in a new tab (as the old
// "Save my contact" button did, with target="_blank") it just opens an
// empty tab for a URL scheme it can't render, which looks like a blank/
// black screen. A real file with the right Content-Type and
// Content-Disposition headers is the standard, reliable way to do this on
// both iPhone (triggers "Add Contact") and Android (downloads a .vcf) --
// routed here by the "/:slug/vcard" redirect in netlify.toml, listed before
// the "/:slug/" catch-all so it isn't swallowed by it.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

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

export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(req.url);

  // The netlify.toml redirect passes the slug as the second-to-last path
  // segment, e.g. /.netlify/functions/vcard/sample-business/vcard.
  const parts = url.pathname.split("/").filter(Boolean);
  const vIdx = parts.lastIndexOf("vcard");
  const slug = (vIdx > 0 ? decodeURIComponent(parts[vIdx - 1]) : "").trim().toLowerCase();

  if (!slug || !SUPABASE_URL || !SECRET) return new Response("Not found", { status: 404 });

  const fields = "name,tagline,location,phone,email,website,status";
  const r = await fetch(`${SUPABASE_URL}/rest/v1/clients?slug=eq.${encodeURIComponent(slug)}&select=${fields}&limit=1`, {
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
  });
  if (!r.ok) return new Response("Could not load this contact right now. Please try again.", { status: 502 });
  const rows = await r.json().catch(() => []);
  const c = rows[0];
  if (!c || c.status === "suspended") return new Response("Not found", { status: 404 });

  const filename = (c.name || "contact").replace(/[^a-z0-9 _-]/gi, "").trim() || "contact";
  return new Response(vcard(c), {
    status: 200,
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.vcf"`,
      "Cache-Control": "no-store",
    },
  });
};
