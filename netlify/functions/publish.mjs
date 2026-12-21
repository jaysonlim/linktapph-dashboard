import { getAllClients, buildFiles, deploy } from "../lib/site-builder.mjs";

const SUPABASE_URL = process.env.SUPABASE_URL;
const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const NETLIFY_TOKEN = process.env.NETLIFY_TOKEN;
const NETLIFY_SITE_ID = process.env.NETLIFY_SITE_ID;

async function getUser(token) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return r.json();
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
