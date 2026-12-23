import { CHECKPOINT_SPIN, spinAtRest, stepSpin, type RailBody, type Spin } from "./rail-motion";

// Checkpoint animation shared by every rail: the timeline rail and the reading rail in the
// sidebar TOC. A checkpoint pops when its state changes, and a checkpoint near the marker
// spins with the marker speed (stepSpin). Writes only `rotate` and Web Animations.

const POP: Keyframe[] = [{ scale: 1 }, { scale: 1.45, offset: 0.4 }, { scale: 1 }];
const POP_TIMING = { duration: 260, easing: "cubic-bezier(0.3, 1.6, 0.5, 1)" };

export interface CheckpointAnimator {
  /**
   * Sets each checkpoint state and advances its spin by `dt` seconds. With `animate` false
   * (the first draw or reduced motion), states change with no pop and nothing spins.
   * Returns true while any checkpoint still spins.
   */
  draw(
    checkpoints: HTMLElement[],
    offsets: number[],
    states: string[],
    marker: RailBody,
    dt: number,
    animate: boolean,
  ): boolean;
}

export function createCheckpointAnimator(): CheckpointAnimator {
  // Keyed by element, so a rail that re-queries its checkpoints keeps their spin.
  const spins = new WeakMap<HTMLElement, Spin & { drawn: number }>();
  return {
    draw(checkpoints, offsets, states, marker, dt, animate) {
      let spinning = false;
      states.forEach((state, i) => {
        const cp = checkpoints[i];
        if (cp.dataset.state !== state) {
          // A change after the first draw plays the stamp-like pop.
          if (animate && cp.dataset.state) cp.animate?.(POP, POP_TIMING);
          cp.dataset.state = state;
        }
        if (!animate) return;
        let s = spins.get(cp);
        if (!s) spins.set(cp, (s = { angle: 0, spin: 0, drawn: 0 }));
        if (
          spinAtRest(s) &&
          Math.abs(offsets[i] - marker.pos) >= CHECKPOINT_SPIN.near &&
          marker.vel === 0
        )
          return;
        stepSpin(s, offsets[i], marker, dt);
        if (spinAtRest(s)) Object.assign(s, { angle: Math.round(s.angle / 90) * 90, spin: 0 });
        else spinning = true;
        const angle = Math.round((s.angle % 360) * 10) / 10;
        if (angle !== s.drawn) {
          s.drawn = angle;
          cp.style.rotate = `${angle}deg`;
        }
      });
      return spinning;
    },
  };
}
