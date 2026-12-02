// Test stub for the astro:transitions/client virtual module: it records each call.
export const calls: string[] = [];
export function navigate(href: string) {
  calls.push(href);
}
