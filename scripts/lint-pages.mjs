// Checks the built HTML for layout mistakes that no source linter can see.
// Usage: node scripts/lint-pages.mjs [dist folder]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const HEADINGS = "h1, h2, h3, h4, h5, h6";
const MEDIA = "img, svg, video, audio, iframe, canvas, input, button, table";

const repeated = (values) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];

/** Returns one message per problem in a page. Redirect pages have no layout to check. */
export function lintPage(html) {
  const { document } = new JSDOM(html).window;
  if (document.querySelector('meta[http-equiv="refresh"]')) return [];
  const all = (selector) => [...document.querySelectorAll(selector)];
  const problems = [];

  for (const id of repeated(all("[id]").map((el) => el.id))) problems.push(`duplicate id "${id}"`);
  for (const block of repeated(all("[data-block]").map((el) => el.dataset.block))) {
    problems.push(`block "${block}" appears more than once`);
  }

  // Full-screen scene pages have no <main> and no text outline.
  const h1 = all("h1").length;
  if (document.querySelector("main") && h1 !== 1) problems.push(`expected one h1, found ${h1}`);

  for (const section of all("section")) {
    // An island can fill its section in the browser, as the comments do.
    if (section.closest("astro-island")) continue;
    const heading = section.querySelector(HEADINGS);
    if (!heading || section.querySelector(MEDIA)) continue;
    const rest = section.cloneNode(true);
    for (const el of rest.querySelectorAll(`${HEADINGS}, script, style`)) el.remove();
    if (!rest.textContent.trim()) {
      problems.push(`section "${heading.textContent.trim()}" has a title and no content`);
    }
  }
  return problems;
}

function main(dist) {
  const pages = fs.existsSync(dist)
    ? fs.readdirSync(dist, { recursive: true }).filter((file) => file.endsWith(".html"))
    : [];
  if (pages.length === 0) {
    console.error(`lint-pages: no HTML in ${dist}. Run "pnpm build" first.`);
    return 1;
  }
  let count = 0;
  for (const page of pages.sort()) {
    for (const problem of lintPage(fs.readFileSync(path.join(dist, page), "utf8"))) {
      console.error(`${page}: ${problem}`);
      count += 1;
    }
  }
  console.log(`lint-pages: ${pages.length} pages, ${count} problems`);
  return count > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv[2] ?? "dist");
}
