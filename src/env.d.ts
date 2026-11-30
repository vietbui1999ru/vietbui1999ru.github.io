// Types for the custom client directive added in astro.config.ts.
declare module "astro" {
  interface AstroClientDirectives {
    "client:afterload"?: boolean;
  }
}

export {};
