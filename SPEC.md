---
status: approved
branch: feat/pill-nav
---
<!-- Critic (Opus, no history) accepted on 2026-12-01 after three rounds; its non-blocking notes are folded in. The owner records approval in /gates. -->
# SPEC: Floating pill for the mobile nav (#59 part 1, step 1)

## Objective
Turn the mobile nav from a full-width bar into a floating pill. This is step 1 of the wheel navbar in #59. The pill is the resting state that the later wheel lifts from. This step adds no hold gesture and no wheel. Success: on a phone the nav is a rounded pill above the bottom edge, about 4 links show, the rest scroll horizontally, an edge fade shows where more links are, the ink and theme buttons stay in reach, and the current page link is in view on every page.

Owner decisions (grill on #59, 2026-12-01): floating pill, inset 12px from the sides and 8px above the safe area, with an ink border. About 4 links show. A soft fade at a clipped edge. The ink and theme buttons are fixed at the right end of the pill, outside the scroll area, after a hairline. The hold does nothing in this step.

Facts this spec relies on:
- `src/components/svelte/PaperMobileNav.svelte` is the mobile nav. It renders under `md:hidden`, with `client:load` and no `transition:persist`, so it mounts again on each ClientRouter page swap. Today it is `fixed inset-x-0 bottom-0`, one `overflow-x-auto` row of 7 links (`w-[4.25rem]`, `min-h-14`), then the ink and theme buttons in the same scroll row.
- The current link is never scrolled into view. On a 375px screen, the `about` link is clipped (it starts at x = 340) and the `playground` link is off screen.
- Space under the page: `main` has `pb-20` (80px) on mobile. The dev monitor sits at `bottom: calc(84px + safe area)` on small screens (`src/lib/dev-monitor/panel.ts:58`). The playground panel sits at `bottom: calc(5rem + safe area)` (`InkPanel.svelte:214`).
- `--shadow-hard-sm` (`2px 2px 0 var(--ink)`) is the small hard ink shadow in `src/styles/global.css`. `bg-paper`, `border-ink` and `bg-pastel-butter` switch with the `dark` class.
- `tests/components/nav-active.test.ts` checks that the mobile nav marks the current link with `aria-current="page"`.

## Design
- Shell: the `<nav>` keeps `aria-label="Mobile site navigation"` and `md:hidden`. It keeps `z-50` and becomes `fixed` with `left: 12px`, `right: 12px` and `bottom: calc(env(safe-area-inset-bottom, 0px) + 8px)`. It is `rounded-full`, with `overflow: hidden`, a 1.5px ink border, `bg-paper/95`, `backdrop-blur` and `--shadow-hard-sm`. The `padding-bottom` safe-area style moves into `bottom`.
- Inside the pill, one flex row has two parts:
  1. The scroller: `data-pill-scroll`, `relative` (so link offsets are measured from it), `flex-1`, `min-w-0`, `overflow-x-auto`, scrollbar hidden, `overscroll-behavior-x: contain`, `scroll-snap-type: x proximity`. It holds the 7 links in `NAV_LINKS` order.
  2. The toggles: `data-pill-toggles`, `shrink-0`, a 1px left border in `journal-3` (the hairline), then the ink button and the theme button, each 44px wide.
- Links: `w-16` (64px), `h-12` (48px), `scroll-snap-align: start`, the same number and label text and the same mono type as today. No dividers between links. The current link gets a rounded `bg-pastel-butter` fill inset 4px inside its box. Other links stay `text-journal-1` on the pill paper.
- Focus: the pill and the scroller clip outlines, so links and toggles get an inset ring: `focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink`.
- Toggle buttons: 44px by 48px. Their handlers, icons, labels and `aria-pressed` do not change.
- Edge fade: a pure function `edgeFade(scrollLeft, clientWidth, scrollWidth)` in `src/lib/pill-scroll.ts` returns `{ start, end }`. `start` is true when `scrollLeft > 1`. `end` is true when `scrollLeft + clientWidth < scrollWidth - 1`. The 1px tolerance covers subpixel scroll positions. The scroller sets `data-fade-start` and `data-fade-end` from it on mount, on `scroll` (passive) and on resize. CSS turns each flag into a 24px gradient mask on that edge of the scroller. The rule sets both `mask-image` and `-webkit-mask-image`, because Safari before 15.4 supports only the prefixed property. With both flags, both edges fade. A mask works on any background, so light and dark mode need no extra rules.
- Current link in view: a pure function `scrollTargetFor(linkLeft, linkWidth, clientWidth, scrollWidth)` in the same module returns the `scrollLeft` that centres the link, clamped to `0` and `scrollWidth - clientWidth`. The current link index comes from the `pathname` prop: `NAV_LINKS.findIndex((l) => isCurrentPage(pathname, l.href))`. The attachment reads the link element at that index. It never reads `activeHref` or `aria-current` from the DOM, because those update in a later effect. `linkLeft` is the link's `offsetLeft` inside the `relative` scroller. On mount, the nav first sets the scroller's `scrollLeft` to the target for the current link at once, with no smooth scroll, and then computes the fade flags. With no current link, `scrollLeft` stays 0. Scroll snap may move the start position to the nearest link edge after this. That is accepted: the current link stays visible.
- The attachment sits on the scroller and looks up links only inside it. `observeSections` gets a name that says what it does.
- Lifecycle: the nav mounts again on each ClientRouter swap. The attachment adds the `scroll` listener on the scroller and the `resize` listener on `window`, and it returns a cleanup that removes both.
- Clearance: `main` keeps `pb-20`. The pill takes about 8px + 51px (48px plus the border) above the safe area, which stays under 80px. At 375px the scroller is about 259px wide (375 - 24 - 3 border - 1 hairline - 88 toggles). The dev monitor and the playground panel stay where they are.
- Desktop (`md` and up) does not change. `PaperNav.svelte` does not change.

## Acceptance Criteria
- AC-1: The mobile nav renders a `[data-pill-scroll]` element with exactly the 7 `NAV_LINKS` links in order, and a `[data-pill-toggles]` element after it with the ink button and then the theme button. No button is inside the scroller, and no link is inside the toggles.
  verify: `npx vitest run tests/components/pill-nav.test.ts -t "structure"`
- AC-2: `edgeFade` returns `{ start: false, end: true }` at the start of an overflowing row, `{ start: true, end: true }` in the middle, `{ start: true, end: false }` at the end, `{ start: false, end: false }` when the row fits, and treats a 1px subpixel gap as no gap.
  verify: `npx vitest run tests/lib/pill-scroll.test.ts -t "edgeFade"`
- AC-3: `scrollTargetFor` centres a link in the middle of the row, returns 0 for the first link, returns `scrollWidth - clientWidth` for the last link, and returns 0 when the row fits.
  verify: `npx vitest run tests/lib/pill-scroll.test.ts -t "scrollTargetFor"`
- AC-4: Mounted on `/playground/` with stubbed layout (scroller `clientWidth` 259, `scrollWidth` 448; link i has `offsetLeft` i * 64 and `offsetWidth` 64), the scroller's `scrollLeft` is 189 (the clamp, 448 - 259), and the scroller has `data-fade-start` and no `data-fade-end`. Mounted on `/`, `scrollLeft` is 0, with `data-fade-end` and no `data-fade-start`. A `scroll` event after a change of `scrollLeft` updates both flags. After `unmount`, a spy on `EventTarget.prototype.removeEventListener` has seen a `"scroll"` call on the scroller and a `"resize"` call on `window` (checked through the spy's `mock.contexts`).
  verify: `npx vitest run tests/components/pill-nav.test.ts -t "scroll"`
- AC-5: The current link still has `aria-current="page"` and no other link does.
  verify: `npx vitest run tests/components/nav-active.test.ts`
- AC-6: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-7: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-8: Build with `VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-pill`, serve that folder with `python3 -m http.server`, and run the Playwright script `scripts/pill-nav-check.mjs <url>` (headless Chromium, safe area 0). At 375 x 812 on `/`, the nav box is 12px from each side and 8px from the bottom. Its corner radius is at least half its height. Every link and toggle is at least 44px tall. Between 3 and 5 links are fully visible. Both toggles are fully visible. A link and a toggle reached with Tab have a computed `outline-style` other than `none` and a negative `outline-offset`, and a screenshot of each is saved for the PR. At 320px wide the page has no horizontal overflow. On `/playground/` the playground link is fully visible on load. On `/` after the scroller is scrolled to its end, the scroller has `data-fade-start` and no `data-fade-end`.
  verify: manual - Playwright geometry check on a fixture build
- AC-9: Owner check on a real phone, in light and dark mode: the pill look, the edge fade, horizontal scroll with snap, and the toggles.
    Also check that the pill corners stay round on iOS Safari (`backdrop-filter` with `overflow: hidden` can draw square corners there).
  verify: manual - owner phone check

Test notes: `tests/components/pill-nav.test.ts` has `describe` blocks named `structure` and `scroll`. Test names inside `structure` do not contain the word "scroll", so `-t "scroll"` selects only the `scroll` block. jsdom has no layout, and the elements do not exist before `render()`, whose flush runs the attachment. So the scroll tests stub getters on `HTMLElement.prototype` before `render()`: `clientWidth` and `scrollWidth` keyed on `this.hasAttribute("data-pill-scroll")`, and `offsetLeft` and `offsetWidth` keyed on the link's index in `NAV_LINKS` (by `href`). In jsdom, `clientWidth` and `scrollWidth` live on `Element.prototype`, so the stubs defined on `HTMLElement.prototype` are own properties there. `afterEach` deletes each own-property stub, or restores the original descriptor where one existed. `scripts/pill-nav-check.mjs` imports `playwright`, which is not a repo dependency; it runs from a scratch folder with Playwright installed, the same as `scripts/site-bench.mjs`. Its header comment says so, in the same words as the `site-bench.mjs` header. The 24px mask can fade a focus ring at a clipped edge; a link that gets focus by Tab scrolls into view, so this is accepted. `tests/lib/pill-scroll.test.ts` has `describe` blocks named `edgeFade` and `scrollTargetFor`.

## Boundaries
### Always
- Keep `edgeFade` and `scrollTargetFor` pure, in `src/lib/pill-scroll.ts`.
- Animate nothing new in this step, other than the mask on scroll.
- Run `svelte-autofixer` on every changed Svelte component.
- Run `~/dotfiles/scripts/spec check SPEC.md` and `~/dotfiles/scripts/floor-guard` before claiming done.
### Ask first
- New dependencies.
- A change to the desktop nav, the nav links or their labels.
- Moving the dev monitor, the playground panel or the `pb-20` on `main`.
### Never
- Add the hold, the lift or the wheel. Those belong to steps 2 and 3 of #59.
- Edit a `verify:` line, or an existing test, to make a check pass.
- Write site copy.

## Open Questions
- Snap strength. Default: `x proximity`. `mandatory` locks to link edges but can fight a slow drag.
- The fade width. Default: 24px.
- The start scroll runs only on mount. A desktop window narrowed to phone width keeps `scrollLeft` at 0 until the next page swap. Default: accept, since a real phone always mounts at phone width.
