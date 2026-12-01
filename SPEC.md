---
status: draft
branch: feat/wheel-lab
---
<!-- Critic (Opus, no history) accepted on 2026-12-01 after eight rounds; its non-blocking notes are folded in. The owner records approval in /gates. -->
# SPEC: Wheel navbar prototype in /ui-lab (#59 part 1, step 2)

## Objective
Build a `/ui-lab` prototype of the wheel navbar, with live sliders, so the owner can tune it on a real phone before the step 3 spec. A held pill lifts and its links turn on a flat ring. Success: on the owner's phone the hold, lift, spin, snap and release work, each slider changes the feel at once, and a "copy values" button gives the tuned numbers for step 3. This is a prototype; the site nav does not change, and the `/ui-lab` page stays a redirect in a production build.

Owner decisions (grill on #59, 2026-12-01):
- Purpose: delight. Tap and horizontal scroll stay the main way to navigate.
- Pickup: hold about 450 ms. Movement over 8px before the hold ends cancels the pickup. During the hold the pill sinks slightly and an ink line fills along its border; the pill lifts when the line closes. The long-press menus are suppressed on the pill.
- Shape: front arc only. About 5 links show on the front half of a flat ring seen from slightly above; the other links turn in from the sides. CSS 3D, animating only `transform` and `opacity`.
- Spin: horizontal drag turns the arc one to one. A flick keeps it turning with friction. It snaps to the nearest link with a small spring bounce. A haptic tick per link where `navigator.vibrate` exists.
- Release opens the front link. A drag up or down off the arc, then release, cancels and puts the pill down.
- Toggles stay out of the wheel; the wheel holds the 7 page links.
- Lift: the pill rises about 24px and scales up a little, a hard ink shadow grows under it, and the page behind dims (paper at 60%). Release reverses it with the spring.
- Reduced motion: the hold does nothing. The wheel is an `aria-hidden` layer; the pill stays a list of links.
- Start: the link under the finger is the front link when the arc opens. A release with no drag opens that link.

Facts this spec relies on:
- `/ui-lab` (`src/pages/ui-lab.astro`) renders only under `astro dev` and redirects to `/` in a build. Its fixtures are Svelte components in `src/components/ui-lab/`, mounted with `client:load`.
- `src/lib/rail-motion.ts` has a pure, sub-stepped spring (`stepRail`: stiffness, damping ratio, a speed cap). The wheel uses its own pure module in the same style.
- `NAV_LINKS` (`src/data/navLinks.ts`) has the 7 links. `--shadow-hard-sm` and `--shadow-hard` are the ink shadows in `src/styles/global.css`. The root font size is 18px, so sizes in this spec are in px.
- jsdom 29 has `PointerEvent`, but no layout, no `setPointerCapture` and no `matchMedia`. Component tests dispatch pointer events as `MouseEvent`s with `pointerType` set by `Object.defineProperty`, as `tests/components/reading-highlight.test.ts` does, and stub `matchMedia`.
- In a production build, `/ui-lab/index.html` is a meta-refresh redirect page. Astro still emits the chunks of `client:load` islands it finds by static analysis (for example `_astro/TimelineRailFixture.*.js`), unreferenced by any page.
- `astro dev --host` serves plain http on the LAN, which is not a secure context, so `navigator.clipboard` is undefined there. `navigator.vibrate` is missing on iOS Safari, and Chrome needs sticky user activation for it (a `pointerup` or `touchend` grants it; a touch `pointerdown` does not).
- `touch-action` is fixed at `pointerdown`. A native pan fires `pointercancel`, and pointer capture does not stop it. A non-passive `touchmove` listener stops the pan only if it is registered before the `touchstart`, and only while a cancel still comes before the pan starts. This spec relies on the weaker claim: a `touchmove` cancelled after the hold, with movement under `cancelMovePx` so far, still stops the pan. Long-press drag libraries rely on the same behaviour. AC-11 confirms it on the phones.

## Design
### Pure module `src/lib/nav-wheel.ts`
- `WHEEL` holds the defaults, one key per slider: `holdMs` 450, `cancelMovePx` 8, `radiusPx` 600 (Revision 1), `tiltDeg` 18, `stepDeg` 7 (Revision 1), `visible` 2 (Revision 1), `stiffness` 220 (1/s^2), `damping` 0.55 (ratio), `friction` 4 (1/s), `snapSpeed` 90 (deg/s), `cancelDyPx` 56, `liftPx` 24, `liftScale` 1.04.
- `holdState(elapsedMs, movedPx, p)` returns `"pending"`, `"cancelled"` or `"lifted"`. Movement over `cancelMovePx` returns `"cancelled"` whatever the time; the fixture only asks before the lift. Otherwise it returns `"lifted"` from `holdMs` on, and `"pending"` before. The charge is `min(1, elapsedMs / holdMs)`, from `holdCharge(elapsedMs, p)`.
- The arc: 7 links, `stepDeg` apart (default 7 after Revision 1), so the front link and two links on each side show in the pill. The wheel `angle` (degrees) puts link `i` at `a = i * stepDeg - angle`, wrapped into `-(count * stepDeg) / 2` to `+(count * stepDeg) / 2`, so a link that leaves one side comes back on the other side, behind.
- `itemPose(i, angle, count, p)` returns `{ a, opacity, scale }`. `opacity = clamp(cos(a) / cos(80°), 0, 1)`: 1 up to 80 degrees from the front, falling to 0 at 90 degrees, and 0 past it. A link past 90 degrees faces away and would show a mirrored label, so it is hidden. Each link also has `backface-visibility: hidden`. `scale = 0.7 + 0.3 * max(0, cos(a))`. The 3D transforms order the links in depth, so the pose has no z-index. (Opacity replaced by Revision 1.)
- `pxToDeg(dx, p) = dx / radiusPx * 180 / PI`: the drag turns the arc one to one at the front.
- `frontIndex(angle, count)` returns the link nearest the front, with wrap-around: `n = Math.round(angle / stepDeg)`, then `((n % count) + count) % count`, so it never returns `-0`. In this module, `step` means `stepDeg`. The wheel angle is not wrapped, so `frontIndex` and `wheelAtRest` work on any angle.
- `stepWheel(body, dt, p)` advances `{ angle, vel, snapping }` after release, in two phases. A released body starts with `snapping: false`. Coast: while `abs(vel) > snapSpeed`, only friction acts (`vel -= vel * friction * h`), so a flick passes links. Snap: once `abs(vel) <= snapSpeed`, a spring with `stiffness` and `damping` pulls the angle to the nearest link angle (a multiple of `stepDeg`), and friction adds to the spring damping: `vel += (stiffness * (target - angle) - 2 * damping * sqrt(stiffness) * vel) * h`, then `vel -= vel * friction * h`. The first sub-step with `abs(vel) <= snapSpeed` sets `snapping: true`, and it stays true. The snap target is worked out again each sub-step as the nearest link angle. It sub-steps at 1/120 s, the same as `stepRail`. `wheelAtRest(body)` is true within 0.2 degrees and 2 deg/s.
- `releaseAction(dyPx, p)` returns `"cancel"` when `abs(dyPx) > cancelDyPx`, else `"open"`.

### Fixture `src/components/ui-lab/NavWheelFixture.svelte`
- A stage section in `/ui-lab`, 375px wide at most, with a static pill: the 7 links (64px wide) and two inert toggle stand-ins, in the floating pill look (ink border, `--shadow-hard-sm`, rounded). The link row overflows and scrolls horizontally, with about 4 links visible (owner decision 2). While the pill is lifted, its own links fade to opacity 0, so only the wheel links show. It is not fixed to the screen, so it does not fight the site nav.
- The pill has `touch-action: pan-x`, `-webkit-touch-callout: none`, and Tailwind `select-none` (it emits `user-select` and `-webkit-user-select`). It has a `contextmenu` handler that calls `preventDefault`; iOS fires no `contextmenu` on long-press, so the callout rule covers iOS. Its links have `draggable="false"`, and a `dragstart` handler calls `preventDefault`, so Chrome Android starts no link drag on long-press.
- At mount, the pill registers a `touchmove` listener with `addEventListener(..., { passive: false })` inside an attachment. Svelte 5 makes an `ontouchmove` attribute passive, so the attribute form does not work. It calls `preventDefault` while lifted, and while pending once `holdCharge` passes 0.8, so the first drag after the lift turns the wheel and does not start a native pan.
- Pointer capture starts only at the lift: `pill.setPointerCapture?.(id)`. During the hold the fixture relies on the implicit capture of touch. With capture from `pointerdown`, browsers that follow Pointer Events 3 would send a normal tap's `click` to the pill, and the link would not navigate.
- Gesture, with pointer events and pointer capture:
  1. `pointerdown` on a link, from touch, mouse or pen, starts the hold timer and stores the link index. The handler never calls `preventDefault`, so a tap keeps its click. The pill gets `data-state="pending"`: it sinks 1px, and an SVG rounded-rect stroke around it fills by `holdCharge`, through `stroke-dashoffset` with `pathLength="1"`. This paint-only change is allowed: the transform-and-opacity rule covers the wheel and the lift.
  2. Movement over `cancelMovePx`, `pointercancel` or `pointerup` before `holdMs` cancels. A `pointerup` before `holdMs` with no movement is a normal tap.
  3. At `holdMs` the fixture measures the held link's rect and the pill's rect before any lift transform applies, then captures the pointer. The pill gets `data-state="lifted"`: it rises `liftPx` and scales by `liftScale`, its hard ink shadow grows from 2px to 4px, and a backdrop dims the stage (paper at 60%). The shadow is an ink-filled element behind the pill, offset with `transform: translate(...)`, so no `box-shadow` animates. The lift, the shadow and the backdrop use a CSS transition of 260 ms on `transform` and `opacity` with `cubic-bezier(0.34, 1.56, 0.64, 1)`, which overshoots a little; the drop reverses it with the same curve. The stacking order, bottom to top: the backdrop, the shadow, the pill, the wheel layer. The wheel layer appears with the held link at the front. The `touchmove` listener from mount stops the page scroll while lifted. A `pointercancel` after the lift counts as a cancel and puts the pill down.
  4. While lifted, horizontal movement sets `angle = startAngle - pxToDeg(dx)`. For the flick, the release velocity is `vel = -pxToDeg(vx)`, where `vx` is the pointer velocity in px/s, with the same sign as the drag. When the time span of the samples is 0 (coalesced events, or frozen fake timers), `vx` is 0, so the velocity is never `NaN` and the wheel always settles. Each change of `frontIndex` calls `navigator.vibrate(8)` when it exists and the haptics checkbox is on.
  5. On `pointerup`, `releaseAction(dy)` decides, where `dy` is the vertical distance from the pointer position at the lift. `"cancel"` drops the pill. `"open"` sets `data-state="settling"` and runs `stepWheel` from the flick velocity until `wheelAtRest`, then opens the front link and returns to `data-state="idle"`. A `pointerdown` during `settling` is ignored, and it does not disarm the click guard. The haptic tick also fires on each `frontIndex` change during the coast and the snap.
  6. A lifted `pointerup` arms a click guard. The guard calls `preventDefault` on the first `click` on the pill and then disarms. The next `pointerdown` also disarms it, because a release after a drag often fires no click. So a release on a link never follows its `href`, and a later normal tap still navigates. Only "navigate on release" navigates after a lift.
- "Open" in the prototype writes `would open: <label>` to a readout. A checkbox "navigate on release" (off by default) does a real navigation instead.
- The wheel layer: `aria-hidden="true"`, with `perspective: 600px`. It is centred horizontally on the held link's centre and vertically on the pill's centre, both from the rects measured at the lift, before the lift transform. `--wheel-y` is that centre minus `liftPx`, so the front link sits on the lifted pill. The horizontal centre is clamped inside the stage. The layer exposes the centre as the CSS variables `--wheel-x` and `--wheel-y` (px, relative to the stage) and is placed with `left` and `top` from them, not with a transform, so the ring transforms stay centred. So the front link opens where the finger is (owner decision 9). Inside it:
  - The ring element has `transform-style: preserve-3d`, `transform-origin` at the wheel layer centre, and `transform: rotateX(-tiltDeg) translateZ(-radiusPx)`, in that order. CSS applies the right-most function first, so the ring moves back by the radius and then tilts around the front link. The front link stays at the wheel layer centre, at its normal size and under the finger, for any tilt (owner decision 9). The ring element gets no `opacity` or `filter`, because either one flattens `preserve-3d`. Fades go on the wheel layer or on each link.
  - Each wheel link is a `<span>` (the layer is `aria-hidden`, so it holds nothing focusable). Each has `transform: rotateY(a) translateZ(radiusPx) scale(scale)`, with `itemPose` opacity. `rotateY` places the links on a ring that lies flat, around the vertical axis. The labels stay upright and face outward.
  - `tiltDeg` is the view angle from above: 0 is eye level, and a larger value shows more of the top of the ring. The rotation is negative, so the far side of the ring rises. Its range is 0 to 40 degrees.
  - Only `transform` and `opacity` change per frame.
- `matchMedia("(prefers-reduced-motion: reduce)")` is read at each `pointerdown`. When it matches, `pointerdown` starts no hold, and the stage shows a one-line note.
- Sliders panel: one range input per `WHEEL` key, with its value. Ranges (min, max, step): `holdMs` 150 to 2000, 50; `cancelMovePx` 2 to 24, 1; `radiusPx` 80 to 260, 5; `tiltDeg` 0 to 40, 1; `stepDeg` 26 to 52, 1; `stiffness` 40 to 600, 10; `damping` 0.2 to 1, 0.05; `friction` 0.5 to 12, 0.5; `snapSpeed` 20 to 300, 10; `cancelDyPx` 24 to 120, 4; `liftPx` 0 to 48, 2; `liftScale` 1 to 1.15, 0.01. Values persist in `localStorage` under `nav-wheel-lab`, inside `try`/`catch`. "Reset" restores `WHEEL`. "Copy values" shows the JSON in a `<pre>`, and also copies it when `navigator.clipboard` exists. Without it, the `<pre>` is the only output, and no error is shown.
- Readouts: the gesture state, the front link, and the frames per second of the last gesture, counted from the lift to `wheelAtRest` or the drop.
- Text in the fixture is UI labels only, with no site copy.

### Revision 1: owner phone feedback (2026-12-01)
The owner tried the prototype on a phone. The hold, the lift and the drag work. Four changes follow. Each rule here replaces the earlier rule it names.
- Flat ring. The ring has minimal curvature. New defaults: `radiusPx` 600 and `stepDeg` 7, so links sit about 73px apart (`2 * radiusPx * sin(stepDeg / 2)`). A new key `visible` (default 2) sets how far the arc reaches: links fade out between `visible - 0.5` and `visible + 0.5` steps from the front, which also hides the wrap seam at 3.5 steps. `itemPose` opacity becomes `clamp(visible + 0.5 - abs(a) / stepDeg, 0, 1)`, and stays 0 at or past 90 degrees. This replaces the 80-to-90-degree fade. Scale keeps its formula, so it stays near 1 on a flat ring. Slider ranges change: `radiusPx` 80 to 1200, step 10; `stepDeg` 3 to 52, step 0.5; new `visible` 1 to 3, step 0.5.
- The wheel lives in the pill. This replaces owner decision 9 and the wheel-layer placement rule. The wheel layer is a child of the pill, centred on the pill's centre, and the pill (`overflow: hidden`) clips it. The `--wheel-x` and `--wheel-y` variables and the rect measurement at the lift go away. At the lift the held link becomes the front link at the pill's centre. The pill links and the two toggle stand-ins fade out while lifted, so the wheel uses the full pill width. The wheel links lose their own border and rounded shape; the front link keeps the butter background and a rounded shape.
- The pill follows the ring. The ring element loses `rotateX` and keeps `translateZ(-radiusPx)`. Instead, the lifted pill wrapper gets `perspective(800px) rotateX(tiltDeg)` before its lift translate and scale, so the pill, its shadow and the wheel tilt as one plane. A positive `tiltDeg` moves the top edge of the pill away from the viewer. The transition stays on `transform`. Every pill wrapper state (idle, pending, lifted, settling) uses the same function list, `perspective(800px) rotateX(..) translateY(..) scale(..)`, with `rotateX(0deg)` and `scale(1)` when flat, so the browser interpolates each function and never falls back to a matrix. The wheel layer keeps `perspective: 600px`.
- The pill lands on the chosen link. When the wheel reaches rest and opens a link, the pill's link row scrolls with no animation so that link sits at the row centre: `scrollLeft = link.offsetLeft + link.offsetWidth / 2 - row.clientWidth / 2`, with the row `position: relative` so `offsetLeft` is measured from the row, clamped by the browser. This happens before the links fade back in. A cancel leaves `scrollLeft` as it was. So a link that was out of view stays in view, and a tap opens it.
- The toggle stand-ins show two placeholder glyphs at idle, so the right end of the pill is not blank.
- Gesture fixes from the verification checkpoint:
  - On `pointerup`, flick samples older than 80 ms are dropped before `vx` is computed. A pause before release gives `vx` 0.
  - The gesture tracks one pointer. A `pointerdown` with `e.isPrimary === false` (an undefined `isPrimary` counts as primary), or while the state is not `idle`, is ignored. `pointermove`, `pointerup` and `pointercancel` from another `pointerId` are ignored. A `pointerdown` during `settling` still does not disarm the click guard.
  - The lift reference point is the last pointer position before the lift, not the `pointerdown` position.
- Earlier text that Revision 1 supersedes:
  - Owner decision 9 (Start): the link under the finger is no longer placed under the finger; it becomes the front link at the pill centre. A release with no drag still opens that link.
  - Gesture step 3: the fixture no longer measures rects at the lift.
  - The wheel-layer placement bullet and its `--wheel-x`, `--wheel-y` and clamp rules. The `perspective: 600px` rule stays.
  - The ring transform `rotateX(-tiltDeg) translateZ(-radiusPx)` becomes `translateZ(-radiusPx)`, and the `tiltDeg` bullet ("the rotation is negative, so the far side of the ring rises") is replaced by the pill tilt above.
  - Slider ranges for `radiusPx` and `stepDeg`, as listed above.
- Tests: Revision 1 removes the `--wheel-x` assertion and its rect stubs in the `gesture` block of `tests/components/nav-wheel-fixture.test.ts`, and updates the `ring` block of `tests/lib/nav-wheel.test.ts` to the new AC-2. The repo has no removed-tests list, so the PR description records both.

## Acceptance Criteria
- AC-1: `holdState` is `"pending"` before `holdMs` with movement at or under `cancelMovePx`, `"lifted"` at `holdMs`, and `"cancelled"` for movement over `cancelMovePx` before `holdMs`. `holdCharge` is 0 at 0, 0.5 at half `holdMs`, and 1 at and after `holdMs`.
  verify: `npx vitest run tests/lib/nav-wheel.test.ts -t "hold"`
- AC-2: With the defaults (`stepDeg` 7, `visible` 2), `itemPose` gives the front link opacity 1 and scale 1, the links one and two steps from the front opacity over 0, and the links three steps from the front opacity 0. With `stepDeg` 52 and `visible` 3, a link at 104 degrees has opacity 0. Opacity and scale are non-increasing as `abs(a)` grows. `frontIndex` wraps: an angle of `-stepDeg / 3` gives index 0, and an angle of `6.6 * stepDeg` gives index 0 (7 links). With angle 0, link 6 is at `-stepDeg` after the wrap.
  verify: `npx vitest run tests/lib/nav-wheel.test.ts -t "ring"`
- AC-3: With the defaults, `stepWheel` from rest at a third of `stepDeg` settles at the nearest link angle and reaches `wheelAtRest` within 2 s of simulated time, at 60 Hz steps. Its first overshoot is less than half of `stepDeg`. Starting on a link angle with a flick of 600 deg/s, it coasts past at least one link and then settles on a link angle other than the start.
  verify: `npx vitest run tests/lib/nav-wheel.test.ts -t "spin"`
- AC-4: `pxToDeg` turns `radiusPx * PI / 180` px into 1 degree. `releaseAction` returns `"cancel"` over `cancelDyPx` up or down and `"open"` otherwise.
  verify: `npx vitest run tests/lib/nav-wheel.test.ts -t "release"`
- AC-5: In the fixture, with fake timers: a touch `pointerdown` on the blog link and no movement gives `data-state="pending"`, then `"lifted"` after `holdMs`. A move of 12px before `holdMs` returns the pill to `data-state="idle"` with no lift. A `pointerup` after the lift with no drag, then fake timers advanced past the settle frames, writes `would open: blog`. The wheel layer is a descendant of the pill. Under reduced motion, a `pointerdown` and `holdMs` of time leave `data-state="idle"`. A `pointercancel` after the lift returns the pill to `data-state="idle"`. After a lifted release, a `click` dispatched on the link has `defaultPrevented` true. After a lift and a release with a drag (no click), with fake timers advanced past the settle, the next tap's `pointerdown`, `pointerup` and `click` leave `defaultPrevented` false.
  verify: `npx vitest run tests/components/nav-wheel-fixture.test.ts -t "gesture"`
- AC-6: The wheel layer has `aria-hidden="true"`. The pill holds 7 links with real `href` values. The pill cancels `contextmenu` (the event's `defaultPrevented` is true after dispatch).
  verify: `npx vitest run tests/components/nav-wheel-fixture.test.ts -t "a11y"`
- AC-7: A slider change updates the value used by the next gesture: with `holdMs` set to 200, a `pointerdown` gives `data-state="lifted"` after 200 ms of fake time. The value is saved in `localStorage` under `nav-wheel-lab`. "Reset" restores `WHEEL`. With `localStorage` throwing, the fixture still renders with `WHEEL`.
  verify: `npx vitest run tests/components/nav-wheel-fixture.test.ts -t "sliders"`
- AC-8: Existing tests still pass.
  verify: `npx vitest run`
  baseline: pass
- AC-9: Lint passes.
  verify: `npx oxlint`
  baseline: pass
- AC-10: In a production build, `/ui-lab/` is still the redirect page, and no HTML page references the fixture.
  verify: `VAULT_ROOT=tests/fixtures/garden-vault npx astro build --outDir .cache/verify-wheel-lab >/dev/null && grep -q "Redirecting" .cache/verify-wheel-lab/ui-lab/index.html && ! grep -rl "NavWheelFixture" .cache/verify-wheel-lab --include=*.html`
- AC-11: Owner tuning on a real phone through `astro dev --host`: the hold, the charge line, the lift, the spin, the snap, the haptic tick (Android), release to open, drag-off to cancel, and the frame-rate readout. The owner copies the tuned values into #59. A quick tap on a pill link navigates. Before tuning, press "Reset" once: saved slider values from the first session override the Revision 1 defaults. Then check that the ring looks nearly flat, that the pill tilts with the wheel, that the wheel fills the pill with no empty side, and that after a release the pill row shows the chosen link at its centre, where a tap opens it. The held link jumps to the pill centre at the lift; note it if that feels wrong. At radius 600, `snapSpeed` 90 deg/s is about 940 px/s, so most flicks skip the coast; tune `snapSpeed` down if a flick feels dead. A page scroll that starts late in the hold, after the charge passes 0.8, may be blocked; note it if it feels wrong. On Chrome Android, watch for a `pointercancel` near the lift: the long-press timeout (about 400 to 500 ms) is close to `holdMs`. The first hold on a fresh page may give no haptic tick until one tap has happened (Chrome sticky activation); that is expected. The owner also says whether opening after the wheel settles feels right.
  verify: manual - owner phone session
- AC-12: In the fixture, with fake timers and `offsetLeft`, `offsetWidth` and `clientWidth` stubbed on the link row and its links, with a positive in-range target `scrollLeft` (jsdom stores `scrollLeft` with no clamp): a lift on the blog link, a left drag of `3 * stepDeg` degrees in px (`3 * radiusPx * stepDeg * PI / 180`), a pause of 200 ms, and a release write `would open: projects` (blog is index 1 in `NAV_LINKS`, projects is index 4). The row's `scrollLeft` then centres that link by the Revision 1 formula. A lift, a drag and an up-or-down release over `cancelDyPx` leave `scrollLeft` unchanged. During a lift, a second pointer's `pointerdown` and `pointerup` leave `data-state="lifted"`. A `pointerdown` with `isPrimary` false on an idle pill starts no hold.
  verify: `npx vitest run tests/components/nav-wheel-fixture.test.ts -t "landing"`

Test notes: `tests/lib/nav-wheel.test.ts` has `describe` blocks named `hold`, `ring`, `spin` and `release`. `tests/components/nav-wheel-fixture.test.ts` has `describe` blocks named `gesture`, `a11y`, `sliders` and `landing`, and uses `vi.useFakeTimers()` with `requestAnimationFrame` stubbed to timers.

## Boundaries
### Always
- Keep the motion rules pure in `src/lib/nav-wheel.ts`.
- Animate only `transform` and `opacity` in the wheel and the lift.
- Run `svelte-autofixer` on every changed Svelte component.
- Run `~/dotfiles/scripts/spec check SPEC.md` and `~/dotfiles/scripts/floor-guard` before claiming done.
### Ask first
- New dependencies.
- Any change to `PaperMobileNav.svelte` or to site pages other than `src/pages/ui-lab.astro`. Adding the fixture to `ui-lab.astro` is in scope.
### Never
- Ship the wheel in the site nav. That is step 3.
- Edit a `verify:` line, or an existing test, to make a check pass. The changes listed under Revision 1 "Tests" are the only exception.
- Write site copy.

## Open Questions
- Arc cutoff. Revision 1 sets it with the `visible` slider.
- Flick velocity. Default: the pointer velocity over the last 80 ms before `pointerup`.
- Snap target. Default: the nearest link when the snap starts, which can pull back a little after a coast. The link nearest the predicted stop (`angle + vel / friction`) is the alternative for step 3.
- `touch-action: pan-x` stops a vertical page scroll that starts on the pill. Accepted in the lab; step 3 records a decision.
- Open delay. Release opens after the coast and the snap end. AC-11 asks the owner whether that delay feels right.
