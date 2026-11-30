---
status: draft
branch: perf/nav-slash
---
<!-- Critic (Opus, no history) accepted spec hash bbdd5c58 on 2026-11-30 after two revisions. The approval record (`spec approve`) is denied to the agent; the owner writes it in /gates. -->

# SPEC: Internal links with a trailing slash (issue #37)

## Objective
Remove the GitHub Pages redirect from every internal link. GitHub Pages serves each page from a folder, so a request for `/blog` returns `301` to `/blog/`. That costs one round trip per click (about 120 ms on the live site, measured 2026-11-30). Success: every internal page link on a built page ends with `/` before any `#` or `?`, so no click hits the redirect. Context: issue #37, option 1 (`trailingSlash: "always"`). Also keep the speed benchmarks from the 2026-11-30 test as repo scripts.

Owner decisions (2026-11-30):
- Fix: option 1 from #37.
- Keep the benchmark scripts.

Definitions:
- An internal page link is an `href` that starts with `/`, is not `/` itself, and whose path has no file extension. Asset links such as `/blog-assets/x/y.png` or `/cv.pdf` are not page links.
- A slashed URL is an internal page link whose path ends with `/`, for example `/thoughts/#slug`.

Facts checked on 2026-11-30:
- With `trailingSlash: "always"`, `astro dev` (5.17) returns 404 for `/blog` and 200 for `/blog/`.
- The repo has no Giscus discussions yet, so the `pathname` mapping loses no comments when paths gain the slash.

Producers of internal URLs (all switch to slashed URLs):
- `src/data/navLinks.ts`; `src/lib/library-view.ts`; `src/lib/garden-feed.ts`; `src/lib/build-wikilink-index.ts`; `src/lib/publish/preview-diff.ts`; `src/fixtures/gardenBlocks.ts`.
- `src/pages/blog/[...slug].astro`, `src/pages/library/[type]/[slug].astro`, `src/pages/projects/[slug].astro`, `src/pages/about.astro`.
- `src/components/svelte/PaperBlogArchive.svelte`, `PaperProjects.svelte`; `src/components/patterns/ProjectCard.svelte`, `ProjectCollection.svelte`; `src/components/library/LibraryShelves.svelte`.

## Acceptance Criteria
- AC-1: `astro.config.ts` sets `trailingSlash: "always"`.
  verify: `rg -q 'trailingSlash:\s*"always"' astro.config.ts`
- AC-2: A pure helper `withSlash(url)` in `src/lib/urls.ts` adds `/` to the end of the path of an internal page link and keeps any `#hash` or `?query` after it (`/thoughts#a` gives `/thoughts/#a`). It returns `/`, an external URL, a protocol-relative URL, an asset path with a file extension, and a slashed URL unchanged.
  verify: `npx vitest run tests/lib/urls.test.ts`
- AC-3: A rehype step applies `withSlash` to every internal `a[href]` in rendered markdown, so raw markdown links in vault notes get the slash too. `astro.config.ts` registers it, and the fixture note `tests/fixtures/garden-vault/Blogs/fixture-post.md` gains the raw link `[thoughts](/thoughts)`, which AC-4 then checks in the build.
  verify: `npx vitest run tests/lib/rehype-trailing-slash.test.ts && rg -q 'rehypeTrailingSlash' astro.config.ts && rg -qF '](/thoughts)' tests/fixtures/garden-vault/Blogs/fixture-post.md`
- AC-4: A verify script `tests/verify/trailing-slash.mjs <dist>` reads every built HTML file. It prints each internal page link whose path does not end with `/`, with its file, and exits non-zero when it finds one. A fixture build has none.
  verify: `VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-slash >/dev/null && node tests/verify/trailing-slash.mjs .cache/verify-slash`
- AC-5: Every producer listed above emits slashed URLs. The wikilink index, the backlink sources and the backlink lookup keys all use slashed URLs, so blog and library backlinks still show. The existing build checks pass with slashed expectations.
  verify: `npx vitest run tests/build tests/lib/build-wikilink-index.test.ts tests/lib/garden-feed.test.ts && VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-slash-lib >/dev/null && node tests/verify/library-detail.mjs .cache/verify-slash-lib/library && node tests/verify/library-tabs.mjs .cache/verify-slash-lib/library/index.html`
- AC-6: The library tabs push `/library/<type>/` URLs with `pushState`, and a load of that URL shows that tab.
  verify: `npx vitest run tests/components/library-shelves.test.ts`
- AC-7: `getRouteProfile` in `src/lib/ink-ambient/config.ts`, the playground check in `sim-config.ts` and the scene check give the same result for a path with and without the trailing slash. The scene check moves out of `AppCanvasIsland.tsx` into a pure helper `isScenePath(path)` in `src/scenes/engine/scene-paths.ts`, which the island imports. New tests: "route profile ignores the trailing slash" in `tests/lib/ink-sim-config.test.ts` and "scene paths ignore the trailing slash" in `tests/lib/scene-paths.test.ts`.
  verify: `npx vitest run tests/lib/ink-sim-config.test.ts tests/lib/scene-paths.test.ts`
- AC-8: On `/blog/` the desktop and mobile navs mark the blog link as current.
  verify: `npx vitest run tests/components/nav-active.test.ts`
- AC-9: `scripts/site-bench.mjs` (load, idle frame rate, click-through navigation and click latency, simulation on and off, 1x and 4x CPU) and `scripts/sim-cpu-bench.mjs` (main-thread busy share of the simulation) are in the repo. Each takes the base URL as its first argument and documents how to run it with Playwright outside the repo. `scripts/nav-bench.mjs` matches links with or without the slash.
  verify: `node --check scripts/site-bench.mjs && node --check scripts/sim-cpu-bench.mjs && node --check scripts/nav-bench.mjs`
- AC-10: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-11: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-12: After the owner merges and the site deploys: `curl -sI` of `/blog/`, `/thoughts/`, `/library/`, `/projects/`, `/about/` and `/playground/` on the live site each return `200`. `CPU=1x node scripts/site-bench.mjs https://vietbui1999ru.github.io 3` shows a lower click-through navigation median than the 2026-11-30 run (about 220 ms).
  verify: manual - live check after deploy

## Boundaries
### Always
- Build page URLs through `withSlash` where code builds them; write literal links with the slash.
- Run `svelte-autofixer` on every changed Svelte component (ask the owner to run it when the sandbox cannot reach svelte.dev).
### Ask first
- New dependencies.
- A change to `build.format`, to the deploy workflow, or to the Giscus mapping.
### Never
- Edit a `verify:` line to make a check pass.
- Change a test assertion except to expect the slashed URL.

## Open Questions
- External links to `/blog/x` without the slash. Default: GitHub Pages still redirects them, so they keep working.
- The dev-only `/_preview` route. Default: it is reached at `/_preview/`; its docs and links change with it.
- The real vault build. Default: the rehype step (AC-3) covers raw markdown links; the owner runs `tests/verify/trailing-slash.mjs` on a real-vault build when convenient.
