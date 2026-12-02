// Test stub for the astro:prefetch virtual module: it records each call.
export const calls: string[] = [];
export function prefetch(url: string) {
  calls.push(url);
}
