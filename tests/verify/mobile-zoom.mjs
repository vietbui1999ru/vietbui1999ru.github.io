// Checks that a production build keeps the mobile zoom rules of #59 outside every @layer.
// Usage: node tests/verify/mobile-zoom.mjs <outDir>
// (a) Some _astro/*.css file sets `touch-action: manipulation` on html.
// (b) The same set of files has a (pointer: coarse) rule with font-size 16px.
// (c) Neither rule is inside an @layer block, so utility classes cannot override them.
import fs from "node:fs";
import path from "node:path";

const [outDir] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: mobile-zoom.mjs <outDir>");
  process.exit(2);
}

const dir = path.join(outDir, "_astro");
const css = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".css"))
  .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
  .join("\n");

/** Returns true when the text at `index` sits inside an @layer block. */
function insideLayer(source, index) {
  const preludes = [];
  let start = 0;
  for (let i = 0; i < index; i++) {
    const c = source[i];
    if (c === "{") preludes.push(source.slice(start, i).trim());
    else if (c === "}") preludes.pop();
    if (c === "{" || c === "}" || c === ";") start = i + 1;
  }
  return preludes.some((prelude) => prelude.startsWith("@layer"));
}

const failures = [];
const touch = css.search(
  /html\{touch-action:manipulation\}|html\s*\{\s*touch-action:\s*manipulation/,
);
if (touch === -1) failures.push("(a) no html { touch-action: manipulation } rule");
else if (insideLayer(css, touch)) failures.push("(c) touch-action rule is inside an @layer");

// The coarse-pointer block whose rule lists textarea and sets 16px.
const font = css.search(
  /@media\s*\(pointer:\s*coarse\)\s*\{[^{}]*textarea[^{}]*\{\s*font-size:\s*16px/,
);
if (font === -1) failures.push("(b) no (pointer: coarse) font-size 16px rule");
else if (insideLayer(css, font)) failures.push("(c) text field font rule is inside an @layer");

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("mobile-zoom: touch-action and 16px text field rules are unlayered");
