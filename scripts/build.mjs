// Assembles the static site that gets published on every GitHub-triggered deploy.
//
// public/ only contains the client dashboard (public/dashboard/). The marketing
// homepage and its images live in site/, which is otherwise only read by the
// "Save and publish" function. This script copies site/'s files into public/ so
// a plain GitHub push also puts the homepage back at "/" -- not just publish.mjs.
import { readdirSync, copyFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteDir = join(root, "site");
const publicDir = join(root, "public");

mkdirSync(publicDir, { recursive: true });

for (const name of readdirSync(siteDir)) {
  if (name.endsWith(".txt")) continue;
  copyFileSync(join(siteDir, name), join(publicDir, name));
  console.log("copied site/" + name + " -> public/" + name);
}
