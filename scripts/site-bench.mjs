// Speed benchmark of a deployed site: cold load, idle frame rate and main-thread
// blocking, click-through navigation and a nav button click, with the ink simulation on
// and off, at 1x and 4x CPU throttle. Prints one JSON line per config, with the median
// of the runs.
//
// Usage: node scripts/site-bench.mjs [base-url] [runs]
//   CPU=1x|4x limits the CPU configs; SIM_ORDER=off-first runs the simulation off first.
//   NET=slow4g throttles the network to Lighthouse slow 4G (see bench-net.mjs).
//   The first config of a session can run against cold caches: rerun in the other order
//   before you read a difference as a cost.
//
// Playwright is not a repo dependency. To run it:
// 1. Install Playwright outside the repo: `npm install playwright` in a scratch folder.
// 2. Run `npx playwright install chromium-headless-shell` there. On Ubuntu 26.04 the
//    repo mise.toml sets PLAYWRIGHT_HOST_PLATFORM_OVERRIDE, and the browser needs
//    libasound2t64.
// 3. Copy this script and bench-net.mjs into the scratch folder and run it there. ES module imports
//    ignore NODE_PATH, so `playwright` must resolve from the script's own folder.
//
// If HTTPS_PROXY is set, Chromium uses that proxy, with its credentials passed
// separately (Chromium ignores credentials inside the proxy URL).
import { chromium } from "playwright";
import { netConditions } from "./bench-net.mjs";

const BASE = process.argv[2] ?? "https://vietbui1999ru.github.io";
const NET = process.env.NET ?? "none";
const NET_CONDITIONS = netConditions(NET);
const RUNS = Number(process.argv[3] ?? 3);
const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.floor(s.length / 2)]) : null;
};

const OBSERVE = () => {
  window.__perf = { lcp: 0, cls: 0, longTasks: [] };
  new PerformanceObserver((l) =>
    l.getEntries().forEach((e) => (window.__perf.lcp = e.startTime)),
  ).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) =>
    l.getEntries().forEach((e) => {
      if (!e.hadRecentInput) window.__perf.cls += e.value;
    }),
  ).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) =>
    l
      .getEntries()
      .forEach((e) => window.__perf.longTasks.push({ start: e.startTime, dur: e.duration })),
  ).observe({ type: "longtask", buffered: true });
  document.addEventListener("astro:page-load", () => (window.__pageLoadAt = performance.now()));
};

async function idle(page, ms) {
  return page.evaluate(async (ms) => {
    const t0 = performance.now();
    const before = window.__perf.longTasks.length;
    let frames = 0;
    let worst = 0;
    let last = t0;
    await new Promise((done) => {
      const f = (now) => {
        frames++;
        worst = Math.max(worst, now - last);
        last = now;
        if (now - t0 < ms) requestAnimationFrame(f);
        else done();
      };
      requestAnimationFrame(f);
    });
    const blocking = window.__perf.longTasks
      .slice(before)
      .reduce((s, t) => s + Math.max(0, t.dur - 50), 0);
    return { fps: (frames * 1000) / (performance.now() - t0), worstFrame: worst, blocking };
  }, ms);
}

async function run(browser, { sim, throttle }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(
    ([sim]) => localStorage.setItem("ink-ambient", sim ? "on" : "off"),
    [sim],
  );
  await context.addInitScript(OBSERVE);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (throttle) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  if (NET_CONDITIONS) await cdp.send("Network.emulateNetworkConditions", NET_CONDITIONS);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const load = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const res = performance.getEntriesByType("resource");
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
    const js = res.filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"));
    const blocking = window.__perf.longTasks.reduce((s, t) => s + Math.max(0, t.dur - 50), 0);
    return {
      ttfb: nav.responseStart,
      fcp,
      lcp: window.__perf.lcp,
      dcl: nav.domContentLoadedEventEnd,
      loadEvent: nav.loadEventEnd,
      cls: window.__perf.cls * 1000,
      tbt: blocking,
      kbTotal: (nav.transferSize + res.reduce((s, r) => s + (r.transferSize || 0), 0)) / 1024,
      kbJs: js.reduce((s, r) => s + (r.transferSize || 0), 0) / 1024,
      requests: res.length + 1,
    };
  });
  const homeIdle = await idle(page, 4000);

  // Click through the top nav links with the client router; time each click to astro:page-load.
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  const hrefs = await page.evaluate(() =>
    [
      ...new Set(
        [...document.querySelectorAll("nav a[href^='/']")].map((a) => a.getAttribute("href")),
      ),
    ]
      .filter((h) => h !== "/" && !h.startsWith("/playground"))
      .slice(0, 6),
  );
  const navTimes = {};
  for (const href of [...hrefs, "/"]) {
    await page.evaluate(() => (window.__pageLoadAt = 0));
    const link = page.locator(`nav a[href='${href}']`).first();
    const t0 = await page.evaluate(() => performance.now());
    if (await link.count()) await link.click();
    else
      await page.evaluate((h) => {
        const a = Object.assign(document.createElement("a"), { href: h });
        document.body.append(a);
        a.click();
      }, href);
    await page
      .waitForFunction(() => window.__pageLoadAt > 0, null, { timeout: 15000 })
      .catch(() => {});
    const t1 = await page.evaluate(() => window.__pageLoadAt);
    navTimes[href] = t1 ? t1 - t0 : null;
    await page.waitForTimeout(600);
  }
  const afterNavIdle = await idle(page, 3000);

  // Click latency of the pen button: event dispatch to the next frame.
  const clickLatency = await page.evaluate(async () => {
    const b = document.querySelector('nav button[aria-label="Add a predator"]');
    if (!b) return null;
    const t0 = performance.now();
    b.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  });

  await context.close();
  return {
    ...load,
    idleFps: homeIdle.fps,
    idleWorstFrame: homeIdle.worstFrame,
    idleBlocking: homeIdle.blocking,
    navTimes,
    navMedian: median(Object.values(navTimes)),
    afterNavFps: afterNavIdle.fps,
    afterNavBlocking: afterNavIdle.blocking,
    clickLatency,
    errors: errors.length,
  };
}

// The sandbox proxy needs its credentials passed separately; Chromium ignores them in the URL.
// A local build skips the proxy: Playwright sends loopback through it, and the proxy refuses loopback.
const isLocal = ["127.0.0.1", "localhost"].includes(new URL(BASE).hostname);
const proxyUrl = process.env.HTTPS_PROXY && !isLocal ? new URL(process.env.HTTPS_PROXY) : null;
const proxy = proxyUrl
  ? {
      server: `${proxyUrl.protocol}//${proxyUrl.host}`,
      username: decodeURIComponent(proxyUrl.username),
      password: decodeURIComponent(proxyUrl.password),
    }
  : undefined;
const browser = await chromium.launch({ proxy });
const throttles =
  process.env.CPU === "1x" ? [false] : process.env.CPU === "4x" ? [true] : [false, true];
const sims = process.env.SIM_ORDER === "off-first" ? [false, true] : [true, false];
for (const throttle of throttles) {
  for (const sim of sims) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await run(browser, { sim, throttle }));
    const keys = Object.keys(runs[0]).filter(
      (k) => typeof runs[0][k] === "number" || runs[0][k] === null,
    );
    const out = Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k]))]));
    const navPages = Object.keys(runs[0].navTimes);
    out.navPerPage = Object.fromEntries(
      navPages.map((p) => [p, median(runs.map((r) => r.navTimes[p]))]),
    );
    out.errors = runs.reduce((s, r) => s + r.errors, 0);
    console.log(
      JSON.stringify({ cpu: throttle ? "4x" : "1x", net: NET, sim: sim ? "on" : "off", ...out }),
    );
  }
}
await browser.close();
