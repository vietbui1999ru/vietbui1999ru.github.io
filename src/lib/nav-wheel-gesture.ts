// Gesture controller of the wheel navbar prototype (#59 step 2): pointer events, the hold
// timer, the frame loop and the click guard. The motion rules live in nav-wheel.ts; this
// module only drives them and reports a view for the fixture to render.
import {
  type WheelBody,
  type WheelParams,
  frontIndex,
  holdCharge,
  liftedRelease,
  moveIntent,
  pxToDeg,
  releaseAction,
  restAngle,
  stepWheel,
  wheelAtRest,
} from "./nav-wheel";

export type WheelState = "idle" | "pending" | "lifted" | "settling" | "swiping" | "gliding";
export interface WheelView {
  state: WheelState;
  charge: number;
  angle: number;
  front: number;
  fps: number;
}
export interface WheelGestureOptions {
  count: number;
  /** Slots on the lifted ring: the links plus the ink item. Defaults to `count`. */
  liftedCount?: number;
  params: () => WheelParams;
  haptics: () => boolean;
  onView: (view: WheelView) => void;
  onOpen: (index: number) => void;
}

/** Flick samples older than this are dropped, in ms. */
const FLICK_WINDOW = 80;
const IDLE: WheelView = {
  state: "idle",
  charge: 0,
  angle: 0,
  front: 0,
  fps: 0,
};

export function installWheelGesture(pill: HTMLElement, o: WheelGestureOptions): () => void {
  let view: WheelView = { ...IDLE };
  let p = o.params();
  let held = -1;
  let start = { x: 0, y: 0, t: 0 };
  let lastPos = { x: 0, y: 0 };
  let pointer = -1;
  let liftAt = { x: 0, y: 0, t: 0, angle: 0 };
  let samples: { x: number; t: number }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let frames = 0;
  let guard = false;
  let body: WheelBody = { angle: 0, vel: 0, snapping: false };
  let last = 0;
  let before = 0; // Front index before the lift; a cancel restores it.
  let reduced = false;
  let pointerFocus = false; // Set by a pointerdown, cleared by a keydown.
  let swipeFrom = { x: 0, angle: 0 }; // A plain swipe turns the wheel from here.
  const ringSlots = o.liftedCount ?? o.count;
  const ink = ringSlots > o.count ? ringSlots - 1 : -1; // The ink slot, when there is one.
  // The ring has the extra ink slot only while lifted or settling.
  const slots = () => (view.state === "lifted" || view.state === "settling" ? ringSlots : o.count);

  const emit = (next: Partial<WheelView>) => {
    view = { ...view, ...next };
    o.onView(view);
  };
  const tick = (front: number) => {
    if (front !== view.front && o.haptics()) navigator.vibrate?.(8);
  };
  const stopLoop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(timer);
  };
  // Back to idle with `front` in the middle; the idle angle is front * stepDeg.
  const finish = (front = view.front) => {
    // A hold cancelled before the lift keeps the fps of the last lifted gesture.
    const lifted = liftAt.t >= start.t;
    const seconds = (Date.now() - liftAt.t) / 1000;
    stopLoop();
    const fps = lifted && seconds > 0 ? Math.round(frames / seconds) : view.fps;
    emit({ ...IDLE, front, angle: front * p.stepDeg, fps });
    held = -1;
    pointer = -1;
  };

  // One frame loop: the charge while pending, the frame count while lifted, the spin after.
  const loop = () => {
    const now = Date.now();
    if (view.state === "pending") emit({ charge: holdCharge(now - start.t, p) });
    if (view.state === "lifted" || view.state === "settling") frames++;
    // Settling ends in an open; gliding, after a plain swipe, only lands a link in the middle.
    if (view.state === "settling" || view.state === "gliding") {
      const dt = Math.min(0.05, now - last > 0 ? (now - last) / 1000 : 1 / 60);
      last = now;
      stepWheel(body, dt, p);
      const front = frontIndex(body.angle, slots(), p);
      tick(front);
      emit({ angle: body.angle, front });
      if (wheelAtRest(body, p)) {
        // The link opened at release (settling) or opens on a tap (gliding): only land it.
        finish(front); // The angle snaps exactly to the front link.
        return;
      }
    }
    frame = requestAnimationFrame(loop);
  };

  const lift = (pointerId: number) => {
    pill.setPointerCapture?.(pointerId);
    liftAt = { ...lastPos, t: Date.now(), angle: held * p.stepDeg };
    before = view.front;
    frames = 0;
    samples = [];
    emit({
      state: "lifted",
      charge: 1,
      angle: liftAt.angle,
      front: held,
    });
  };

  const down = (e: PointerEvent) => {
    pointerFocus = true;
    if (view.state === "settling" || view.state === "gliding") return; // The guard stays armed.
    // One pointer at a time; an undefined isPrimary (synthetic events) counts as primary.
    if (view.state !== "idle" || e.isPrimary === false) return;
    guard = false;
    const link = (e.target as Element).closest?.("a");
    if (!link || !pill.contains(link)) return;
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    p = o.params();
    held = [...pill.querySelectorAll("a")].indexOf(link);
    start = { x: e.clientX, y: e.clientY, t: Date.now() };
    lastPos = { x: e.clientX, y: e.clientY };
    pointer = e.pointerId;
    emit({ state: "pending", charge: 0 });
    timer = setTimeout(() => lift(e.pointerId), p.holdMs);
    frame = requestAnimationFrame(loop);
  };

  // A mostly sideways move before the lift: turn the pill in place, with no lift.
  const startSwipe = (e: PointerEvent) => {
    clearTimeout(timer);
    pill.setPointerCapture?.(e.pointerId);
    before = view.front;
    swipeFrom = { x: start.x, angle: view.front * p.stepDeg };
    samples = [];
    emit({ state: "swiping", charge: 0 });
    move(e);
  };

  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    if (view.state === "pending") {
      lastPos = { x: e.clientX, y: e.clientY };
      const intent = moveIntent(e.clientX - start.x, e.clientY - start.y, p);
      if (intent === "cancel") finish();
      if (intent === "swipe") startSwipe(e);
    } else if (view.state === "swiping") {
      samples = [
        ...samples.filter((s) => Date.now() - s.t <= FLICK_WINDOW),
        { x: e.clientX, t: Date.now() },
      ];
      const angle = swipeFrom.angle - pxToDeg(e.clientX - swipeFrom.x, p);
      const front = frontIndex(angle, o.count, p);
      tick(front);
      emit({ angle, front });
    } else if (view.state === "lifted") {
      const now = Date.now();
      samples = [...samples.filter((s) => now - s.t <= FLICK_WINDOW), { x: e.clientX, t: now }];
      const angle = liftAt.angle - pxToDeg(e.clientX - liftAt.x, p);
      const front = frontIndex(angle, slots(), p);
      tick(front);
      emit({ angle, front });
    }
  };

  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    if (view.state === "pending") return finish(); // A normal tap; its click goes through.
    if (view.state === "swiping") return endSwipe(e);
    if (view.state !== "lifted") return;
    guard = true;
    if (releaseAction(e.clientY - liftAt.y, p) === "cancel") return finish(before);
    if (reduced) {
      // No coast and no snap animation: open the front link at once.
      // The ink item in front opens itself; the pill returns to the link it started on.
      const open = view.front;
      finish(open === ink ? before : open);
      return o.onOpen(open);
    }
    const vel = flickVel(e);
    const { open, target } =
      ink < 0 ? plainRelease(vel) : liftedRelease(view.angle, vel, before, ringSlots, p);
    body = { angle: view.angle, vel, snapping: false, target };
    last = Date.now();
    emit({ state: "settling" });
    // Open at release the slot the wheel will rest on; the settle plays on.
    o.onOpen(open);
  };

  const flickVel = (e: PointerEvent) => {
    const now = Date.now();
    samples = samples.filter((s) => now - s.t <= FLICK_WINDOW);
    const first = samples[0];
    const span = first ? (now - first.t) / 1000 : 0;
    return -pxToDeg(first && span > 0 ? (e.clientX - first.x) / span : 0, p);
  };
  // With no ink slot the ring rests on the nearest link and opens it.
  const plainRelease = (vel: number) => {
    const target = Math.round(restAngle(view.angle, vel, p) / p.stepDeg) * p.stepDeg;
    return { open: frontIndex(target, o.count, p), target };
  };
  // The released body, pinned to the link where today's physics would rest.
  const release = (e: PointerEvent): WheelBody => {
    const vel = flickVel(e);
    const target = Math.round(restAngle(view.angle, vel, p) / p.stepDeg) * p.stepDeg;
    return { angle: view.angle, vel, snapping: false, target };
  };
  // A swipe release coasts and lands a link in the middle; it opens nothing.
  const endSwipe = (e: PointerEvent) => {
    guard = true;
    if (reduced) return finish(view.front);
    body = release(e);
    last = Date.now();
    emit({ state: "gliding" });
  };

  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    if (view.state === "pending") finish();
    if (view.state === "lifted" || view.state === "swiping") finish(before);
  };
  const click = (e: Event) => {
    if (!guard) return;
    guard = false;
    e.preventDefault();
  };
  const prevent = (e: Event) => e.preventDefault();
  // Keyboard focus brings a link to the middle; focus from a pointer does not.
  const focusin = (e: Event) => {
    if (pointerFocus || view.state !== "idle") return;
    const i = [...pill.querySelectorAll("a")].indexOf(e.target as HTMLAnchorElement);
    if (i >= 0) emit({ front: i, angle: i * p.stepDeg });
  };
  const keydown = () => {
    pointerFocus = false;
  };
  // Registered at mount and not passive, so it can stop the pan before it starts.
  const touchmove = (e: TouchEvent) => {
    const turning = view.state === "lifted" || view.state === "swiping";
    if (turning || (view.state === "pending" && view.charge > 0.8)) e.preventDefault();
  };

  const listeners: [string, EventListener, AddEventListenerOptions?][] = [
    ["pointerdown", down as EventListener],
    ["pointermove", move as EventListener],
    ["pointerup", up as EventListener],
    ["pointercancel", cancel as EventListener],
    ["click", click, { capture: true }],
    ["contextmenu", prevent],
    ["dragstart", prevent],
    ["touchmove", touchmove as EventListener, { passive: false }],
    ["focusin", focusin],
  ];
  for (const [type, fn, opts] of listeners) pill.addEventListener(type, fn, opts);
  // Tab fires its keydown before focus moves into the pill, so listen on the window.
  window.addEventListener("keydown", keydown, true);
  o.onView(view);
  return () => {
    stopLoop();
    for (const [type, fn, opts] of listeners) pill.removeEventListener(type, fn, opts);
    window.removeEventListener("keydown", keydown, true);
  };
}
