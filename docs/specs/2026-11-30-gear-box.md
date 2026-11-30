---
status: draft
branch: feat/gear-box
---
<!-- Critic (Opus, no history) accepted on 2026-11-30 after two revisions; the second pass asked only for the AC-9 verify line it supplied, applied verbatim. The approval record (`spec approve`) is denied to the agent; the owner writes it in /gates. -->
# SPEC: Playground controls collapse into a living gear box

## Objective
The playground control panel (`InkPanel.svelte`) takes too much space, most of all on phones. Collapse it into a small square box with a gear icon. A click on the box expands the panel out of the box, and closing the panel contracts it back into the box. The box acts like a small living creature: it breathes, spins at random, and leans toward a nearby pointer, so that it says "click me". Success: on a 390 px wide phone, the collapsed control takes one 48 px square. The expanded panel fits the screen above the mobile nav, and the visitor reaches every control without a long scroll.

Owner request (2026-11-30): "mobile first, make the ribbon small, just a box/square shape with a gear icon that expands to a more phone-fit playground settings. For normal browsers, also make the tool expand from and contract to the shape of a box with gear icon. Make the box spin left/right from 15 to 180 degrees randomly, like a living box, with a 'hey click on me' behaviour: breathe in and out rapidly like a living creature. Go wild."

Facts this spec relies on:
- `InkPanel` renders only on `/playground/`, in the `overlay` slot of `BaseLayout`, with `client:load`.
- The panel talks to `InkAmbient` only through window events (`CONFIG_EVENT`, `RESTART_EVENT`, `STATS_EVENT`, and the add and reset events). This spec does not change those events.
- The simulation treats `[data-ink-obstacle]` elements as obstacles and watches that attribute (`page-watch.ts`).

## Design
- Collapsed state: a 48 px square button (`aria-label="open playground controls"`, `aria-expanded="false"`) with the Lucide `Settings` gear icon, in the site style (1.5 px ink border, `bg-paper-raised`, hard shadow). It sits at the bottom right above the mobile nav on phones and at the top right below the nav on wider screens: the same corners the panel uses now.
- Expanded state: the panel grows out of the box corner (transform origin at the box) and shrinks back into it on close. The header holds a close button with the gear icon at the same place as the box, so the gear stays fixed on screen while the panel opens around it.
- Phone layout (below 768 px): a sheet across the width above the mobile nav, at most 70 dvh tall. The top row holds the pen, pencil, reset and restart buttons and the stats line. Each control group is a `<details>` section, closed at the start, so the sheet opens short.
- Wide layout (768 px and up): the current 20 rem panel, with every group open.
- Living motion (collapsed only):
  - Breath: a fast, soft scale pulse of about 1.0 to 1.06, at about 1.1 s per cycle, with a small shadow change.
  - Spin: after a random wait of 2.5 to 6 s, the box turns left or right by a random angle from 15 to 180 degrees with a springy overshoot. It holds there briefly, then springs back to 0 degrees, so that the gear stays readable.
  - Lean: when the pointer comes within about 140 px, the box tilts a few degrees and moves up to 4 px toward it. A quick "excited" wiggle plays the first time the pointer arrives.
  - Press: the box squashes on press, and the gear spins once on open.
- The motion stops when the panel is open, when the tab is hidden, and under `prefers-reduced-motion: reduce`. Under reduced motion the box is static and the panel opens with no scale animation.
- Open state per visit: the panel starts collapsed on every screen size. Escape closes it and returns focus to the box.
- Obstacle: `data-ink-obstacle="panel"` sits on an outer wrapper that never transforms. Its size is the box when collapsed and the full panel when open. All motion and scale run on an inner element through inline style or CSS variables, never through class toggles, so the obstacle rect stays true and pointer moves do not trigger the page watcher.
- Placement: `z-40`. On phones, bottom `calc(5rem + env(safe-area-inset-bottom))` and max height `min(70dvh, 100dvh - 6rem)`, above the `z-50` mobile nav.
- Focus: the panel is non-modal and does not trap focus. Focus moves only on a user open (to the close button) and a user close (to the gear button), never on mount.
- Layout: the component reads `matchMedia("(min-width: 768px)")` once, on each open.

## Acceptance Criteria
- AC-1: A pure module `src/lib/ink-ambient/gear-box-motion.ts` exports `nextSpin(rng)`. It returns `{ waitMs, angleDeg }`, where `waitMs` is in [2500, 6000] and `|angleDeg|` is in [15, 180]. Both signs occur. It also exports `leanToward(box, pointer, radius)`, which returns `{ x, y, deg }`. All three values are 0 outside the radius, and `|x|`, `|y|` are at most 4 inside it. The module has no DOM code.
  verify: `npx vitest run tests/lib/gear-box-motion.test.ts`
- AC-2: Collapsed, `InkPanel` renders only the gear button, named "open playground controls", with `aria-expanded="false"` and no control inputs. The `data-ink-obstacle="panel"` wrapper has no `transform` style in either state, and the motion runs on an inner element.
  verify: `npx vitest run tests/components/ink-panel.test.ts -t "gear box"`
- AC-3: A user click on the gear button expands the panel: every control renders with its label and current value, and the close button has `aria-expanded="true"` and focus. A click on close, or Escape, collapses it and moves focus to the gear button. Mounting moves no focus.
  verify: `npx vitest run tests/components/ink-panel.test.ts -t "gear box"`
- AC-4: Below 768 px, every control group is a native `<details>` element, closed at the start. The group content is always in the DOM (no `{#if}` on the content). The top row holds the pen, pencil, reset and restart buttons. From 768 px, the groups render open.
  verify: `npx vitest run tests/components/ink-panel.test.ts -t "phone layout"`
- AC-5: The existing control behaviour holds, with the existing tests and `setup()` unchanged: each control dispatches its key, restart sends the seed, reset restores the defaults, the unlimited cap disables the number field, and the stats line warns only above `FRAME_BUDGET_MS`.
  verify: `npx vitest run tests/components/ink-panel.test.ts`
- AC-6: The box carries `data-living` only when motion is on. Under `prefers-reduced-motion: reduce` it has no `data-living`, and after mount with fake timers `vi.getTimerCount()` is 0.
  verify: `npx vitest run tests/components/ink-panel.test.ts -t "reduced motion"`
- AC-7: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-8: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-9: `npx astro check` reports no errors in `InkPanel.svelte` or `gear-box-motion.ts`. The repository has 65 earlier errors elsewhere; this spec does not fix them.
  verify: `out=$(npx astro check --minimumSeverity error 2>&1); printf "%s" "$out" | rg -q "Result \(" || exit 2; printf "%s" "$out" | rg -q "InkPanel\.svelte|gear-box-motion\.ts" && exit 1 || exit 0`
- AC-10: On unmount, when the panel opens, and when the tab is hidden, the spin timer and the pointer listener are removed. With fake timers, `vi.getTimerCount()` is 0 after `unmount()`.
  verify: `npx vitest run tests/components/ink-panel.test.ts -t "gear box"`
- AC-11: In a phone-sized and a desktop browser, the box breathes, spins and leans. The panel grows from and shrinks into the box, the phone sheet fits above the mobile nav, and the simulation keeps out of the box and the open panel.
  verify: manual - browser check at 390 px and 1280 px wide

Test notes: new tests sit in `describe` blocks named exactly `gear box`, `phone layout` and `reduced motion`. They stub `matchMedia` per query (`min-width: 768px`, `prefers-reduced-motion: reduce`), as `tests/components/timeline-rail.test.ts` does, and use fake timers for spin timers.

## Boundaries
### Always
- Keep motion maths in `src/lib/ink-ambient/gear-box-motion.ts`, free of DOM code.
- Run `svelte-autofixer` on every new or changed Svelte component.
- Run `~/dotfiles/scripts/spec check SPEC.md` and `~/dotfiles/scripts/floor-guard` before claiming done.
### Ask first
- New dependencies.
- A change to the panel events or the simulation.
### Never
- Edit a `verify:` line or a test to make a check pass.
- Write site copy. UI labels only: "open playground controls", "close playground controls".
- Change the nav spawn buttons or `PaperMobileNav`.

## Open Questions
- Default open state on desktop. Default: collapsed everywhere, because the living box invites the first click.
- Whether the box remembers open or closed across visits. Default: no, per visit only.
