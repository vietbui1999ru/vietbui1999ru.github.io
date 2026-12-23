// Main-thread cost of the ink simulation: CDP TaskDuration and ScriptDuration over 5 s
// of idle on the home page and /blog/, simulation on and off, at 1x and 4x CPU. Prints
// the busy share of the main thread in percent of wall time, the median of the runs.
// Headless Chromium has no GPU, so canvas drawing runs in software and reads higher than
// on a real device.
//
// Usage: node scripts/sim-cpu-bench.mjs [base-url] [runs]
//
// Playwright is not a repo dependency. To run it:
// 1. Install Playwright outside the repo: `npm install playwright` in a scratch folder.
// 2. Run `npx playwright install chromium-headless-shell` there. On Ubuntu 26.04 the
//    repo mise.toml sets PLAYWRIGHT_HOST_PLATFORM_OVERRIDE, and the browser needs
//    libasound2t64.
// 3. Copy this script into the scratch folder and run it there. ES module imports
//    ignore NODE_PATH, so `playwright` must resolve from the script's own folder.
//
// If HTTPS_PROXY is set, Chromium uses that proxy, with its credentials passed
// separately (Chromium ignores credentials inside the proxy URL).
import { chromium } from "playwright";
const proxyUrl = process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : null;
const proxy = proxyUrl
  ? {
      server: `${proxyUrl.protocol}//${proxyUrl.host}`,
      username: decodeURIComponent(proxyUrl.username),
      password: decodeURIComponent(proxyUrl.password),
    }
  : undefined;
const browser = await chromium.launch({ proxy });
const BASE = process.argv[2] ?? "https://vietbui1999ru.github.io";
const RUNS = Number(process.argv[3] ?? 3);
const med = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function sample(sim, rate, path) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript((s) => localStorage.setItem("ink-ambient", s ? "on" : "off"), sim);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForTimeout(2000);
  const m = async () =>
    Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]),
    );
  const a = await m();
  await page.waitForTimeout(5000);
  const b = await m();
  const objects = await page.evaluate(() => !!document.querySelector("canvas.ink-ambient-canvas"));
  await ctx.close();
  // Busy share of the main thread, in percent of wall time (throttled time counts as busy).
  return {
    task: ((b.TaskDuration - a.TaskDuration) / 5) * 100,
    script: ((b.ScriptDuration - a.ScriptDuration) / 5) * 100,
    canvas: objects,
  };
}

for (const rate of [1, 4]) {
  for (const path of ["/", "/blog/"]) {
    const row = { cpu: `${rate}x`, path };
    for (const sim of [false, true]) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) runs.push(await sample(sim, rate, path));
      row[sim ? "on" : "off"] = {
        mainThreadBusyPct: +med(runs.map((r) => r.task)).toFixed(1),
        scriptPct: +med(runs.map((r) => r.script)).toFixed(1),
        canvas: runs[0].canvas,
      };
    }
    console.log(JSON.stringify(row));
  }
}
await browser.close();
