/**
 * Edge barrel. Identical to the root export but named to make the intent explicit: this surface has no
 * `node:`-builtin imports, so it runs unchanged on Cloudflare Workers, Vercel Edge, Deno, Bun, and the browser.
 * The only Node-specific entry point is `@takk/tribunal/node`.
 */

export * from "../index";
