// Build check for #37: every internal page link in the built HTML ends with a slash, so
// no click hits the GitHub Pages /x -> /x/ redirect.
// Usage: node tests/verify/trailing-slash.mjs <dist>
// Prints each internal page link without the slash, with its file. Exits 1 when it finds one.
import fs from "node:fs";
import path from "node:path";

const dist = process.argv[2];
if (!dist || !fs.existsSync(dist)) {
  console.error("usage: node tests/verify/trailing-slash.mjs <dist>");
  process.exit(2);
}

// The same rule as withSlash in src/lib/urls.ts.
function missingSlash(url) {
  if (!url.startsWith("/") || url.startsWith("//")) return false;
  const p = url.split(/[?#]/, 1)[0];
  if (p === "/" || p.endsWith("/")) return false;
  return !/\.[a-z0-9]+$/i.test(p.slice(p.lastIndexOf("/") + 1));
}

function* htmlFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name.endsWith(".html")) yield full;
  }
}

let pages = 0;
const bad = [];
for (const file of htmlFiles(dist)) {
  pages++;
  const html = fs.readFileSync(file, "utf-8");
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g))
    if (missingSlash(href)) bad.push(`${path.relative(dist, file)}: ${href}`);
}

for (const line of bad) console.log(`missing slash: ${line}`);
console.log(`${pages} pages, ${bad.length} internal links without a trailing slash`);
process.exit(bad.length ? 1 : 0);
