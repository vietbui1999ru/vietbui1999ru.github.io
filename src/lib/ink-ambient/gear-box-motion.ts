// Motion maths for the playground gear box: when and how far it spins, and how it
// leans toward a nearby pointer. Free of DOM code; InkPanel.svelte applies the values.

/** A source of random numbers in [0, 1): Math.random or SeededRng.next. */
export type Rng = () => number;

export const SPIN_WAIT_MS = { min: 2500, max: 6000 } as const;
export const SPIN_ANGLE_DEG = { min: 15, max: 180 } as const;
/** Largest shift toward the pointer, in pixels on each axis. */
export const LEAN_MAX_PX = 4;
/** Largest tilt toward the pointer, in degrees. */
export const LEAN_MAX_DEG = 6;

export interface Spin {
  waitMs: number;
  angleDeg: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Lean {
  x: number;
  y: number;
  deg: number;
}

const between = (rng: Rng, min: number, max: number) => min + (max - min) * rng();

/** The next random spin: a wait, then a turn left (negative) or right of 15 to 180 degrees. */
export function nextSpin(rng: Rng): Spin {
  const waitMs = between(rng, SPIN_WAIT_MS.min, SPIN_WAIT_MS.max);
  const size = between(rng, SPIN_ANGLE_DEG.min, SPIN_ANGLE_DEG.max);
  return { waitMs, angleDeg: rng() < 0.5 ? -size : size };
}

/**
 * The lean toward `pointer` from the box centre `box`. It is 0 outside `radius` and
 * grows as the pointer comes closer. The tilt follows the horizontal side of the pointer.
 */
export function leanToward(box: Point, pointer: Point, radius: number): Lean {
  const dx = pointer.x - box.x;
  const dy = pointer.y - box.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= radius || dist === 0) return { x: 0, y: 0, deg: 0 };
  const pull = 1 - dist / radius;
  return {
    x: (dx / dist) * LEAN_MAX_PX * pull,
    y: (dy / dist) * LEAN_MAX_PX * pull,
    deg: Math.sign(dx) * LEAN_MAX_DEG * pull,
  };
}
