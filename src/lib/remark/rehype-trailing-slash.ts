import type { RehypePlugins } from "astro";
import { visit } from "unist-util-visit";
import { withSlash } from "../urls";

/** A single rehype plugin as Astro types it; hast types are not a direct dependency. */
type RehypePlugin = Extract<RehypePlugins[number], (...args: never[]) => unknown>;

/** The part of a hast element this step reads. */
export interface LinkElement {
  type: "element";
  tagName: string;
  properties: Record<string, unknown>;
  children?: unknown[];
}

/**
 * Adds the trailing slash to every internal page link in rendered markdown (#37), so a
 * raw markdown link such as `[x](/thoughts)` in a vault note skips the GitHub Pages redirect.
 */
export const rehypeTrailingSlash: RehypePlugin = () => (tree) => {
  visit(tree, "element", (node) => {
    const el = node as unknown as LinkElement;
    const href = el.properties?.href;
    if (el.tagName === "a" && typeof href === "string") el.properties.href = withSlash(href);
  });
};
