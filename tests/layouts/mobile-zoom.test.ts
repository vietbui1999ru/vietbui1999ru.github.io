import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// jsdom applies no stylesheet media queries, so these tests read the rules from the source.
// tests/verify/mobile-zoom.mjs checks the built CSS (#59).
const css = fs.readFileSync(path.resolve("src/styles/global.css"), "utf8");
const layout = fs.readFileSync(path.resolve("src/layouts/BaseLayout.astro"), "utf8");

/** The CSS from the #59 marker to the end of the file: these rules are outside every layer. */
function unlayeredTail(source: string): string {
  const marker = "/* Mobile zoom (#59)";
  const start = source.indexOf(marker);
  return start === -1 ? "" : source.slice(start);
}

describe("mobile zoom (#59)", () => {
  it("turns off double-tap zoom on the root and keeps pinch zoom", () => {
    expect(unlayeredTail(css)).toMatch(/html\s*\{[^}]*touch-action:\s*manipulation/);
  });

  it("keeps text-entry controls at 16px or more on touch screens", () => {
    const tail = unlayeredTail(css);
    expect(tail).toMatch(/@media \(pointer: coarse\)/);
    expect(tail).toMatch(/textarea/);
    expect(tail).toMatch(/select/);
    expect(tail).toMatch(/font-size:\s*16px/);
  });

  it("never blocks pinch zoom in the viewport meta (WCAG 1.4.4)", () => {
    const viewport = layout.match(/<meta name="viewport" content="([^"]+)"/)?.[1] ?? "";
    expect(viewport).not.toBe("");
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)/);
    expect(viewport).not.toMatch(/maximum-scale\s*=\s*1(\.0)?\b/);
  });
});
