// Geometry check of the mobile nav pill (#59, AC-8) on a served build. Prints one line per
// check and exits 1 when any check fails. Screenshots of the focus rings go to the cwd.
//
// Usage: node scripts/pill-nav-check.mjs <base-url>
//
// Playwright is not a repo dependency. To run it:
// 1. Install Playwright outside the repo: `npm install playwright` in a scratch folder.
// 2. Run `npx playwright install chromium-headless-shell` there. On Ubuntu 26.04 the
//    repo mise.toml sets PLAYWRIGHT_HOST_PLATFORM_OVERRIDE, and the browser needs
//    libasound2t64.
// 3. Copy this script into the scratch folder and run it there. ES module imports
//    ignore NODE_PATH, so `playwright` must resolve from the script's own folder.
//
// Headless Chromium has a zero safe area, so the pill sits exactly 8px from the bottom.
import { chromium } from "playwright";

const BASE = process.argv[2];
if (!BASE) {
  console.error("usage: pill-nav-check.mjs <base-url>");
  process.exit(2);
}
const NAV = 'nav[aria-label="Mobile site navigation"]';
const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

const browser = await chromium.launch();
const open = async (width, path) => {
  const page = await browser.newPage({ viewport: { width, height: 812 }, hasTouch: true });
  await page.goto(BASE + path, { waitUntil: "load" });
  // The nav scrolls the current link into view when its island hydrates.
  await page.waitForFunction(
    (sel) => !document.querySelector(sel)?.closest("astro-island")?.hasAttribute("ssr"),
    NAV,
  );
  return page;
};

// Geometry at 375px on the home page.
let page = await open(375, "/");
const g = await page.evaluate((sel) => {
  const nav = document.querySelector(sel);
  const scroller = nav.querySelector("[data-pill-scroll]");
  const box = nav.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const links = [...scroller.querySelectorAll("a")].map((a) => a.getBoundingClientRect());
  const buttons = [...nav.querySelectorAll("[data-pill-toggles] button")].map((b) =>
    b.getBoundingClientRect(),
  );
  const inside = (r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
  return {
    left: box.left,
    right: innerWidth - box.right,
    bottom: innerHeight - box.bottom,
    height: box.height,
    radius: parseFloat(getComputedStyle(nav).borderTopLeftRadius),
    minTap: Math.min(...[...links, ...buttons].map((r) => r.height)),
    fullLinks: links.filter((r) => r.left >= view.left - 0.5 && r.right <= view.right + 0.5).length,
    togglesVisible: buttons.length === 2 && buttons.every(inside),
  };
}, NAV);
check(
  "12px from each side",
  Math.abs(g.left - 12) < 0.5 && Math.abs(g.right - 12) < 0.5,
  `${g.left} / ${g.right}`,
);
check("8px from the bottom", Math.abs(g.bottom - 8) < 0.5, g.bottom);
check("corner radius >= half height", g.radius >= g.height / 2, `${g.radius} vs ${g.height}`);
check("tap targets >= 44px", g.minTap >= 44, g.minTap);
check("3 to 5 links fully visible", g.fullLinks >= 3 && g.fullLinks <= 5, g.fullLinks);
check("both toggles visible", g.togglesVisible, g.togglesVisible);

// Focus rings, reached with Tab.
for (const [name, sel] of [
  ["link", `${NAV} [data-pill-scroll] a`],
  ["toggle", `${NAV} [data-pill-toggles] button`],
]) {
  await page.locator(sel).first().focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return {
      style: s.outlineStyle,
      offset: parseFloat(s.outlineOffset),
      tag: document.activeElement.tagName,
    };
  });
  check(`${name} focus ring inset`, ring.style !== "none" && ring.offset < 0, JSON.stringify(ring));
  await page.locator(NAV).screenshot({ path: `pill-focus-${name}.png` });
}

// Fade flags after a scroll to the end.
const flags = await page.evaluate(async (sel) => {
  const scroller = document.querySelector(`${sel} [data-pill-scroll]`);
  scroller.scrollLeft = scroller.scrollWidth;
  await new Promise((r) => setTimeout(r, 200));
  return {
    start: scroller.hasAttribute("data-fade-start"),
    end: scroller.hasAttribute("data-fade-end"),
  };
}, NAV);
check("scrolled to end: fade start only", flags.start && !flags.end, JSON.stringify(flags));
await page.close();

// The current link is fully visible on /playground/.
page = await open(375, "/playground/");
const current = await page.evaluate((sel) => {
  const scroller = document.querySelector(`${sel} [data-pill-scroll]`);
  const link = scroller.querySelector('a[href="/playground/"]').getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  return { link: [link.left, link.right], view: [view.left, view.right] };
}, NAV);
check(
  "playground link visible on /playground/",
  current.link[0] >= current.view[0] - 0.5 && current.link[1] <= current.view[1] + 0.5,
  JSON.stringify(current),
);
await page.close();

// No horizontal page overflow at 320px.
page = await open(320, "/");
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
check("no horizontal overflow at 320px", overflow <= 0, overflow);
await page.close();
await browser.close();

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  (${r.detail})`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
