// Checks that a production build loads the dev monitor only behind the ?perf flag.
// Usage: node tests/verify/perf-hud.mjs <outDir>
// (a) Exactly one _astro/*.js file holds the monitor: it contains "toggle dev monitor".
// (b) No HTML page names that chunk (no src and no modulepreload).
// (c) Every JS file that references the chunk also reads the flag (sessionStorage, "dev-monitor").
// (d) index.html has no data-dev-monitor.
import fs from "node:fs";
import path from "node:path";

const [outDir] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: perf-hud.mjs <outDir>");
  process.exit(2);
}

function walk(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, ext);
    return entry.name.endsWith(ext) ? [full] : [];
  });
}

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const js = walk(path.join(outDir, "_astro"), ".js").map((file) => ({
  file,
  text: fs.readFileSync(file, "utf8"),
}));
const monitors = js.filter((f) => f.text.includes("toggle dev monitor"));
if (monitors.length !== 1) fail(`(a) expected one monitor chunk, found ${monitors.length}`);
const chunk = path.basename(monitors[0].file);

const html = walk(outDir, ".html");
const naming = html.filter((file) => fs.readFileSync(file, "utf8").includes(chunk));
if (naming.length)
  fail(`(b) ${naming.length} pages name ${chunk}, for example ${path.relative(outDir, naming[0])}`);

const importers = js.filter((f) => f.file !== monitors[0].file && f.text.includes(chunk));
if (!importers.length) fail(`(c) no JS file imports ${chunk}`);
for (const { file, text } of importers) {
  if (!text.includes("sessionStorage") || !text.includes("dev-monitor"))
    fail(`(c) ${path.basename(file)} imports ${chunk} without the ?perf flag check`);
}

if (fs.readFileSync(path.join(outDir, "index.html"), "utf8").includes("data-dev-monitor"))
  fail("(d) index.html contains data-dev-monitor");

console.log(
  `ok: monitor chunk ${chunk}, ${importers.length} importer(s) behind the flag, ${html.length} pages clean`,
);
