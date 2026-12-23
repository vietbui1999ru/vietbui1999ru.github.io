import { RAIL_MOTION, atRest, bounceRatio, stepRail } from "./rail-motion";
import { createCheckpointAnimator } from "./rail-checkpoints";
import { checkpointStates, markerOffset, type RailMode } from "./timeline-rail";

// Wires every server-rendered timeline rail in `root`. A frame loop moves the marker with
// the spring in rail-motion.ts. Checkpoints spin and pop through rail-checkpoints.ts,
// the same animation as the reading rail.
//
// Cost per frame: one layout read (the rail top), then compositor-only writes. The marker
// moves with translate3d and the line segments with scaleY, so no frame restyles the entries
// or runs layout. Checkpoint offsets are cached and measured again only on resize. Writes
// happen only when a value changes. The loop runs only while the rail is on screen and the
// marker or a checkpoint is moving.
// data-rail-target and data-rail-bounce expose the target and bounce ratio for the dev monitor.

/** Pointer idle this long (ms) counts as stopped. */
const STOP_MS = 80;
/** Half the marker size, so the marker centre sits on the rail position. */
const MARKER_HALF = 6.5;

/** Wires every rail in `root`. Returns a function that removes their listeners (#42). */
export function installTimelineRails(root: ParentNode): () => void {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const cleanups = [...root.querySelectorAll<HTMLElement>("[data-rail]")].map((rail) =>
    installRail(rail, reduce),
  );
  return () => cleanups.forEach((cleanup) => cleanup());
}

function installRail(rail: HTMLElement, reduce: MediaQueryList | undefined): () => void {
  const marker = rail.querySelector<HTMLElement>("[data-rail-marker]");
  const passed = rail.querySelector<HTMLElement>('[data-rail-line="passed"]');
  const upcoming = rail.querySelector<HTMLElement>('[data-rail-line="upcoming"]');
  const checkpoints = [...rail.querySelectorAll<HTMLElement>("[data-checkpoint]")];
  const animator = createCheckpointAnimator();
  const body = { pos: 0, vel: 0 };
  let offsets: number[] = [];
  let height = 0;
  let drawnPos = Number.NaN;
  let mode: RailMode = "scroll";
  let pointerY = 0;
  let lastMove = { t: 0, y: 0 };
  let strokeSpeed = 0;
  let frame = 0;
  let last = 0;
  let visible = true;

  /** Checkpoint centres relative to the rail top; layout only changes on resize. */
  const measure = () => {
    const rect = rail.getBoundingClientRect();
    const top = rect.top;
    height = rect.height;
    offsets = checkpoints.map((cp) => {
      const r = cp.getBoundingClientRect();
      return r.top + r.height / 2 - top;
    });
  };

  /** Writes the marker and checkpoints; returns true while any checkpoint still spins. */
  const draw = (dt: number, animate: boolean) => {
    if (body.pos !== drawnPos) {
      drawnPos = body.pos;
      const ratio = height > 0 ? body.pos / height : 0;
      if (marker)
        marker.style.transform = `translate3d(0, ${(body.pos - MARKER_HALF).toFixed(1)}px, 0)`;
      if (passed) passed.style.transform = `scaleY(${ratio.toFixed(4)})`;
      if (upcoming) upcoming.style.transform = `scaleY(${(1 - ratio).toFixed(4)})`;
    }
    return animator.draw(
      checkpoints,
      offsets,
      checkpointStates(offsets, body.pos),
      body,
      dt,
      animate,
    );
  };

  const target = (top: number) =>
    markerOffset({ mode, pointerY, viewportHeight: window.innerHeight }, { top, height });

  const tick = (now: number) => {
    // The only layout read of the frame, before any write.
    const goal = target(rail.getBoundingClientRect().top);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const moving = mode === "pointer" && now - lastMove.t < STOP_MS;
    // Moving: chase with no overshoot. Stopped: bounce by the speed of the last stroke.
    const bounce = moving ? 0 : bounceRatio(strokeSpeed);
    const reduced = !!reduce?.matches;
    if (reduced) Object.assign(body, { pos: goal, vel: 0 });
    else stepRail(body, goal, height, dt, bounce, RAIL_MOTION);
    rail.dataset.railTarget = goal.toFixed(0);
    rail.dataset.railBounce = bounce.toFixed(2);
    const settled = atRest(body, goal) && !moving;
    if (settled) Object.assign(body, { pos: goal, vel: 0 });
    const spinning = draw(dt, !reduced);
    if ((settled && !spinning) || !visible) {
      strokeSpeed = 0;
      frame = 0;
    } else frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (frame || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const t = event.timeStamp;
    const dt = t - lastMove.t;
    // Recent speed in px/s, smoothed, so a stroke that slows down before it stops bounces
    // little. A pause longer than STOP_MS starts a new stroke.
    const v = dt > 0 ? (Math.abs(event.clientY - lastMove.y) / dt) * 1000 : 0;
    strokeSpeed = dt > STOP_MS ? v : 0.5 * v + 0.5 * strokeSpeed;
    lastMove = { t, y: event.clientY };
    mode = "pointer";
    pointerY = event.clientY;
    wake();
  };
  const onPointerLeave = () => {
    mode = "scroll";
    wake();
  };
  rail.addEventListener("pointermove", onPointerMove);
  rail.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("scroll", wake, { passive: true });
  const remeasure = () => {
    measure();
    drawnPos = Number.NaN;
    wake();
  };
  const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(remeasure) : null;
  if (resize) resize.observe(rail);
  else window.addEventListener("resize", remeasure);
  const seen =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          wake();
        })
      : null;
  seen?.observe(rail);

  // Place the marker at its first target with no motion.
  measure();
  body.pos = target(rail.getBoundingClientRect().top);
  draw(0, false);
  rail.dataset.railReady = "";

  return () => {
    rail.removeEventListener("pointermove", onPointerMove);
    rail.removeEventListener("pointerleave", onPointerLeave);
    window.removeEventListener("scroll", wake);
    window.removeEventListener("resize", remeasure);
    resize?.disconnect();
    seen?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    visible = false;
  };
}
