// Internal page URLs end with a slash (#37). GitHub Pages serves each page from a folder
// and redirects /x to /x/, so a link without the slash costs one round trip per click.

/** True for an internal page link: starts with one "/", is not "/", and has no file extension. */
function isPageLink(url: string): boolean {
  if (!url.startsWith("/") || url.startsWith("//")) return false;
  const path = url.split(/[?#]/, 1)[0];
  if (path === "/" || path.endsWith("/")) return false;
  const last = path.slice(path.lastIndexOf("/") + 1);
  return !/\.[a-z0-9]+$/i.test(last);
}

/** True when `pathname` is the page `href` links to, with or without the trailing slash. */
export function isCurrentPage(pathname: string, href: string): boolean {
  return withSlash(pathname) === withSlash(href);
}

/** Adds "/" to the end of the path of an internal page link; keeps any ?query or #hash. */
export function withSlash(url: string): string {
  if (!isPageLink(url)) return url;
  const cut = url.search(/[?#]/);
  return cut === -1 ? `${url}/` : `${url.slice(0, cut)}/${url.slice(cut)}`;
}
