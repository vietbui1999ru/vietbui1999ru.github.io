---
status: draft
branch: feat/perf-hud
---
<!-- Critic (Opus, no history) accepted on 2026-11-30 after two revisions; the second pass asked only for the AC-7(a) search string and the AC-5 wording it supplied, applied verbatim. The approval record (`spec approve`) is denied to the agent; the owner writes it in /gates. -->
# SPEC: Page-switch performance in the dev monitor

## Objective
The owner cannot see how fast pages load when moving between them. Add a small performance section to the existing dev monitor (`src/lib/dev-monitor/`). It shows the time of each page switch, broken into its parts, and the load metrics of a full page load. Keep the monitor clean: the performance numbers come first, the old pointer and rail rows fold away, and the collapsed monitor is one short line. Success: after a page switch, the collapsed monitor shows that switch's time, and the open monitor shows where the time went.

Owner request (2026-11-30): "add metrics/performance monitor when switching between pages/sites"; "add the perf monitor to the overlay we have. Keep overlay clean, meaningful and not bloated or too big." Owner choice: a tiny HUD, hidden unless `?perf` is in the URL or the site runs under `astro dev`.

Facts this spec relies on:
- `BaseLayout` loads the monitor only under `astro dev` (`import.meta.env.DEV`), by a dynamic import.
- `createPanel` appends the panel to `document.body` once. The `ClientRouter` swap replaces `document.body`, so the panel is removed on the first page switch and never comes back. This is a bug today.
- Astro's `ClientRouter` fires, in order: `astro:before-preparation` (link clicked, before the fetch), `astro:after-preparation` (new page fetched and parsed), `astro:before-swap`, `astro:after-swap`, `astro:page-load`.
- In dev, timings are slower than production (modules are not bundled). The monitor states the mode it runs in.

## Design
- Section `perf`, first in the panel, with these rows:
  - `switch`: the last page switch in ms, from `astro:before-preparation` to the first frame painted after `astro:page-load` (two `requestAnimationFrame` calls). Below it, the parts: `fetch` (before-preparation to after-preparation), `swap` (after-preparation to after-swap), `paint` (after-swap to the painted frame). `paint` ends at the first frame after the new DOM is ready; a native view-transition animation can still be running then. Back and forward count as switches (Astro fires the same events). A prefetch cache hit only shortens `fetch`.
  - `recent`: the median and the slowest of the last 10 switches, and their count.
  - `load`: for the full page load: TTFB, FCP and LCP in ms. LCP shows `-` where the browser has no LCP entry type.
  - `weight`: the bytes moved since the last switch (sum of `transferSize` of the resource entries), and the JS part, in KB. Cached files and cross-origin files without `Timing-Allow-Origin` report 0. Hover prefetches made on the old page count against the switch that follows.
  - `main`: the long-task time in the last 5 s, as ms and as a percentage of the 5 s. It shows `-` where the browser has no `longtask` entry type.
- Header: the title names the mode: `dev monitor · dev` or `dev monitor · build`. A `switch` badge with the last switch time is the first badge, before the request and error badges. It shows `-` until the first switch, and turns amber above 300 ms and red above 1000 ms.
- Switch marks: a new `before-preparation` replaces any pending marks. A `page-load` with no pending start (a hard load) records nothing. A failed fetch or a prevented preparation ends in a full load, which drops the marks.
- The `pointer`, `rail` and `page` sections move into one `<details>` group named `motion`, closed at the start. `window.__devMonitor.trace` keeps its data, so `scripts/rail-trace.mjs` still works.
- The panel survives page switches. The `<style>` element sits inside the `.dm` root (the swap also removes head elements that the new page lacks). `createPanel` returns `attach()`, and an `astro:after-swap` listener calls `attach()` on the same root, which keeps its open or closed state. The `history` patches, the observers and the listeners are installed once, behind the existing `window.__devMonitor` guard.
- Observers: each `PerformanceObserver.observe()` call is guarded by `PerformanceObserver.supportedEntryTypes`, because `longtask` and `largest-contentful-paint` exist only in Chromium.
- Phones (below 768 px): when closed, the panel is a compact pill at the bottom left, as wide as its header only, so that it does not cover the playground gear box at the bottom right. When open, it keeps the current full width.
- Load in production: the bundled `<script>` of `BaseLayout`, next to the monitor import, reads the URL. `?perf` sets the `sessionStorage` key `dev-monitor` to `"on"` for the visit, and `?perf=off` removes it. Each `sessionStorage` call is wrapped in try/catch. Without the flag, a production visitor downloads no monitor code, because the dynamic import is not reached.

## Acceptance Criteria
- AC-1: `metrics.ts` exports `switchBreakdown(marks)`. It takes the `start`, `fetched`, `swapped` and `painted` times and returns `{ total, fetch, swap, paint }` in whole ms. It returns `null` when a mark is missing or out of order.
  verify: `npx vitest run tests/lib/dev-monitor-metrics.test.ts -t "switchBreakdown"`
- AC-2: `metrics.ts` exports `summarize(times)`, which returns `{ count, median, max }` for a list of switch times, and `{ count: 0, median: 0, max: 0 }` for an empty list. It also exports `busyShare(tasks, now, windowMs)`, which returns the long-task ms inside the window (a task that starts before the window counts only its part inside it) and that time as a share of the window.
  verify: `npx vitest run tests/lib/dev-monitor-metrics.test.ts -t "summarize|busyShare"`
- AC-3: `metrics.ts` exports `switchTone(ms)`: `"info"` up to 300, `"warn"` above 300 up to 1000, `"error"` above 1000.
  verify: `npx vitest run tests/lib/dev-monitor-metrics.test.ts -t "switchTone"`
- AC-4: After the ClientRouter events fire in order and two frames pass, the panel's `switch` row and header badge show the total, and the row shows the fetch, swap and paint parts. `recent` counts the switch. A hard-load `page-load` with no start records nothing. A second `before-preparation` before `after-preparation` drops the first switch's marks, and only the second switch is recorded.
  verify: `npx vitest run tests/components/dev-monitor.test.ts -t "switch"`
- AC-5: After a swap that replaces `document.body` and removes the head `<style>` elements, the panel is in the new body with the same open or closed state, and its style element is still connected. Calling `installDevMonitor()` twice, then calling `history.pushState` once, logs exactly one `route` event.
  verify: `npx vitest run tests/components/dev-monitor.test.ts -t "survives"`
- AC-6: The panel's first section is `perf`. The pointer, rail and page rows sit inside one closed `<details>` named `motion`.
  verify: `npx vitest run tests/components/dev-monitor.test.ts -t "layout"`
- AC-7: The `BaseLayout` script sets the `sessionStorage` key `dev-monitor` to `"on"` for `?perf` and removes it for `?perf=off`. It imports the monitor when `import.meta.env.DEV` is true or that key is `"on"`. In the production build, `tests/verify/perf-hud.mjs <outDir>` confirms these 4 things:
  - (a) Exactly one `_astro/*.js` file contains `toggle dev monitor` (the toggle's aria-label). That file is the monitor chunk M.
  - (b) No `**/*.html` file contains M's file name (no `src` and no `modulepreload`).
  - (c) Every JS file that references M also contains `sessionStorage` and `"dev-monitor"`.
  - (d) `index.html` has no `data-dev-monitor`.
  verify: `VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-perf-hud >/dev/null && node tests/verify/perf-hud.mjs .cache/verify-perf-hud`
- AC-8: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-9: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-10: In a browser under `astro dev` and on a preview build with `?perf`, the panel stays across page switches. The collapsed header shows each switch's time, and the open panel shows the parts, the load metrics, the weight and the main-thread share. On a 390 px viewport the closed pill does not cover the gear box.
  verify: manual - browser check under astro dev and astro preview

Test notes: the component tests go in a new file `tests/components/dev-monitor.test.ts`, in `describe` blocks named `switch`, `survives` and `layout`. They fire the Astro events on `document` and stub `PerformanceObserver` (with `supportedEntryTypes`) and `performance.getEntriesByType`. The `requestAnimationFrame` stub holds callbacks in a queue, and the test runs exactly the frames it needs, because the motion loop queues itself again on every frame. Each test starts with `delete window.__devMonitor` and `vi.resetModules()`, because the install guard lives on `window`.

## Boundaries
### Always
- Keep the timing maths in `src/lib/dev-monitor/metrics.ts`, free of DOM code.
- Run `~/dotfiles/scripts/spec check SPEC.md` and `~/dotfiles/scripts/floor-guard` before claiming done.
### Ask first
- New dependencies (for example `web-vitals`).
- Showing the monitor to visitors without `?perf`.
### Never
- Edit a `verify:` line or a test to make a check pass.
- Remove the `trace` or `events` data from `window.__devMonitor`.
- Write site copy.

## Open Questions
- Thresholds. Default: amber above 300 ms and red above 1000 ms for a switch.
