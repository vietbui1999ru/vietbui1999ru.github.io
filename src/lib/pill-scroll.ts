// Scroll maths for the mobile nav pill (#59). Pure, so it is tested without layout.

/** Subpixel scroll positions can leave a gap under 1px at either end. */
const TOLERANCE = 1;

/** Which edges of the scroller hide links, so the CSS fades them. */
export function edgeFade(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
): { start: boolean; end: boolean } {
  return {
    start: scrollLeft > TOLERANCE,
    end: scrollLeft + clientWidth < scrollWidth - TOLERANCE,
  };
}

/** The scrollLeft that centres a link, clamped to the scroll range. */
export function scrollTargetFor(
  linkLeft: number,
  linkWidth: number,
  clientWidth: number,
  scrollWidth: number,
): number {
  const max = Math.max(0, scrollWidth - clientWidth);
  const centred = linkLeft + linkWidth / 2 - clientWidth / 2;
  return Math.min(max, Math.max(0, centred));
}
