import type { Plugin } from "unified";
import type { Root } from "hast";
import { visit } from "unist-util-visit";
import { withSlash } from "../urls";

/**
 * Adds the trailing slash to every internal page link in rendered markdown (#37), so a
 * raw markdown link such as `[x](/thoughts)` in a vault note skips the GitHub Pages redirect.
 */
export const rehypeTrailingSlash: Plugin<[], Root> = () => (tree) => {
  visit(tree, "element", (node) => {
    const href = node.properties?.href;
    if (node.tagName === "a" && typeof href === "string") node.properties.href = withSlash(href);
  });
};
