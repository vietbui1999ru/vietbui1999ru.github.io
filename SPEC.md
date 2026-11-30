---
status: draft
branch: feat/ink-idle
---
<!-- Critic (Opus, no history) accepted on 2026-11-30 after two revisions. Implementation notes from the critic: entrypoint as `new URL("./src/lib/directives/afterload.ts", import.meta.url)`; default-export a `ClientDirective`; keep the directive self-contained (Astro inlines it as an IIFE); declare `"client:afterload"` on `AstroClientDirectives` in `src/env.d.ts`. The approval record (`spec approve`) is denied to the agent; the owner writes it in /gates. -->
# SPEC: Start the ink simulation after the page content

## Objective
Load the page content first and the ink simulation second. Today the ink island starts with `client:load`, so its script (55 KB, 20 KB gzipped, the largest of the 70 KB of page JS) downloads, parses and draws while the content loads. Start it after the page has loaded and the browser is idle, and fade the canvas in. Keep every behaviour the deferral could break: pen, pencil and reset clicks before the start, the ink on/off toggle, and the snapshot restore. Success: on a slow 4G phone profile, FCP and LCP improve or stay level, and no other bench metric gets worse.

Owner request (2026-11-30): "let the website and its pages and contents load and prioritize loading fast first instead of both at the same time". Owner decision: follow the recommended changes, mitigate the trade-offs, and add a slow 4G setting to the bench.

Facts this spec relies on:
- Astro 5.17.3 `client:idle` calls `requestIdleCallback(hydrate, { timeout })`. That waits for an idle main thread, not an idle network, so on slow 4G a 500 ms cap fires while content is still downloading. Astro integrations can add a custom client directive with `addClientDirective({ name, entrypoint })` in the `astro:config:setup` hook.
- An island's component script is fetched only when its directive calls `load()`. Deferring the directive defers the download.
- On a ClientRouter swap, a persisted island runs its directive again, and the Svelte hydrator reuses the mounted app, the same as with `client:load` today.
- The nav ink toggle sets the `ink-ambient-disabled` class on `<html>` and writes `localStorage`. The island reads that class when it starts, so a toggle before the start already works.
- Pen and pencil (`SpawnButton`) and the nav reset button send window events. Before the island starts, no listener exists, and those clicks are lost.
- The simulation step is cheap (about 0.25 ms per frame for 10 objects in the playground readout). The cost to defer is the download, the parse and the drawing.

## Design
- Directive `client:afterload`, in `src/lib/directives/afterload.ts`, added by a small integration in `astro.config.ts`. It waits for the window `load` event (or goes on at once when `document.readyState` is `"complete"`). Then it calls `requestIdleCallback(hydrate, { timeout: 500 })`, or `setTimeout(hydrate, 200)` where `requestIdleCallback` is missing.
- Non-playground pages: `<InkAmbient client:afterload transition:persist="ink-ambient" />`. `/playground/` keeps `client:load`, because there the simulation is the content.
- Click queue: `spawn-state.ts` gets `requestSpawn(role)`, `requestReset()` and `attachSpawnConsumer(handlers)`.
  - With no consumer attached, a request waits in a queue, stamped with `performance.now()`. The queue keeps at most `MANUAL_SPAWN_CAP` spawns per role. Several resets collapse into one, and a reset clears the spawns queued before it. A request older than 3000 ms is dropped when the queue drains.
  - `attachSpawnConsumer` drains the queue in order, then forwards each new request at once. It returns a detach function, and after detach requests queue again.
  - Queued spawns drain whether ink is on or off, which matches the current handlers (they add objects even while the animation is off).
  - Before the start, the buttons cannot know the cap, so they look not-full. Clicks past `MANUAL_SPAWN_CAP` per role are dropped silently, without the shake. `addManual` still caps a restored world. This is accepted.
  - The module imports no simulation code, so the nav bundle stays small.
- `SpawnButton` and the nav reset button call `requestSpawn` and `requestReset`. The island keeps its window event listeners, so the playground panel and any other sender still work.
- Mount order: the island attaches the consumer after `resize()`, `restoreWorld()` and its window listeners, just before `start()`, so drained requests act on the restored world. It detaches on unmount.
- Fade-in: the canvas starts at opacity 0. Inside `frame()`, after the first `renderer.draw`, the island sets `data-ink-ready` on the canvas, and CSS fades it to full opacity over 300 ms. A `prefers-reduced-motion: reduce` rule removes the transition. If ink is off at mount, no frame runs and the canvas stays at opacity 0. It fades in when the visitor turns ink on. Turning ink off clears the canvas, and the attribute stays. A persisted island keeps the attribute across page switches, so it does not fade again.
- Bench: a pure module `scripts/bench-net.mjs` exports the profile table and `netConditions(name)`, which returns the CDP parameters for `Network.emulateNetworkConditions`. For `slow4g` it returns `{ offline: false, latency: 562.5, downloadThroughput: 188743.68, uploadThroughput: 86400 }`. That is Lighthouse mobile slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up) with the DevTools multipliers 3.75 for latency and 0.9 for throughput. Throughput is in bytes per second: 1474.56 kbps * 1024 / 8 and 675 kbps * 1024 / 8. `scripts/site-bench.mjs` imports it, applies it when `NET=slow4g`, and adds a `net` field to each line. `NET` defaults to none, which is today's behaviour. The usage comment says to copy both files into the scratch folder.

## Acceptance Criteria
- AC-1: In the production build, every non-playground page with the simulation renders the ink island with `client="afterload"` and `data-astro-transition-persist="ink-ambient"`. `/playground/` renders it with `client="load"`. The check extends `tests/verify/ink-persist.mjs`.
  verify: `VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-ink-idle >/dev/null && node tests/verify/ink-persist.mjs .cache/verify-ink-idle`
- AC-2: The directive waits for the window `load` event, then for `requestIdleCallback` with a 500 ms timeout, then hydrates. When the document is already complete, it skips the wait for `load`. Without `requestIdleCallback`, it hydrates after 200 ms.
  verify: `npx vitest run tests/lib/afterload-directive.test.ts`
- AC-3: The queue rules hold in `spawn-state.ts`: queueing with no consumer, the per-role limit, reset collapsing and clearing earlier spawns, the 3000 ms expiry by `performance.now()`, in-order draining on attach, direct forwarding while attached, and queueing again after detach.
  verify: `npx vitest run tests/lib/ink-spawn-state.test.ts -t "queue"`
- AC-4: A click on a pen or pencil `SpawnButton` before any consumer is attached reaches the consumer once it attaches. The cap behaviour (disabled look, shake, note) is unchanged once the island reports the cap.
  verify: `npx vitest run tests/components/paper-nav-spawn.test.ts`
- AC-5: Mounted with stubs for `getContext`, `matchMedia`, `requestAnimationFrame` and the observers, the island attaches a spawn consumer after it restores the world and before its first frame, and detaches it on unmount. Queued requests reach the world after mount.
  verify: `npx vitest run tests/components/ink-ambient-island.test.ts -t "queue"`
- AC-6: In the same setup, the canvas has no `data-ink-ready` before the first frame and has it after. With ink off at mount, it has no `data-ink-ready`.
  verify: `npx vitest run tests/components/ink-ambient-island.test.ts -t "fade"`
- AC-7: `netConditions("slow4g")` returns exactly `{ offline: false, latency: 562.5, downloadThroughput: 188743.68, uploadThroughput: 86400 }`, and `netConditions("none")` returns null.
  verify: `node tests/verify/site-bench-net.mjs`
- AC-8: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-9: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-10: Measurement. Build `origin/main` and this branch with the fixture vault, and serve each locally. Run the bench on both with `NET=slow4g CPU=4x` and with `CPU=1x`, 5 runs, in both `SIM_ORDER` orders.
  - The noise of a metric is the gap between the medians of the two orders on the same build.
  - Pass: with slow 4G, branch FCP and LCP are at most main plus max(5%, noise). No other metric gets worse by more than its noise.
  - Report the numbers and the noise in the PR. `kbJs` is sampled 1.5 s after load and may now miss the island; report it with that note.
  verify: manual - bench comparison of main and branch builds
- AC-11: In a browser on a full load, the pens fade in after the content. A pen click made before they appear spawns a pen once they do. The ink toggle set to off before the start keeps the simulation off. Returning from `/playground/` restores the shared objects. Under reduced motion the canvas appears with no fade.
  verify: manual - browser check on a preview build

Test notes: queue tests sit in a `describe` named `queue`; island tests go in a new file `tests/components/ink-ambient-island.test.ts`, in `describe` blocks named `queue` and `fade`. The island test stubs `HTMLCanvasElement.prototype.getContext`, `matchMedia`, `requestAnimationFrame`, `ResizeObserver`, `IntersectionObserver` and `MutationObserver`. `tests/verify/site-bench-net.mjs` imports only `scripts/bench-net.mjs`, so it runs without Playwright.

Allowed test changes: `tests/components/paper-nav-spawn.test.ts` asserts window `ink-ambient-add-*` events today. It may change to assert `requestSpawn` through an attached consumer, because the buttons stop sending those events. No assertion about the cap, the shake or the note may be removed.

## Boundaries
### Always
- Keep the queue in `spawn-state.ts`, free of simulation imports.
- Run `svelte-autofixer` on every changed Svelte component.
- Run `~/dotfiles/scripts/spec check SPEC.md` and `~/dotfiles/scripts/floor-guard` before claiming done.
### Ask first
- New dependencies.
- A change to the simulation rules, caps or drawing.
- Deferring the nav, the content islands or `/playground/`.
### Never
- Edit a `verify:` line, or a test other than the allowed one, to make a check pass.
- Remove the island's window event listeners.
- Write site copy.

## Open Questions
- The idle cap after `load`. Default: 500 ms.
- A cap on the wait for `load`. Nothing caps it, so heavy media or a slow third-party request (for example the KaTeX stylesheet) delays the pens until `load` fires. Default: no cap. If AC-11 shows long delays, add a maximum wait of 3000 ms (whichever fires first), and run the critic again.
- The fade length. Default: 300 ms.
