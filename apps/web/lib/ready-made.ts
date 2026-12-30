/**
 * The app's screens read the address in the browser, so the page a server sends is the same for every space, issue,
 * chef and settings section. It's made once, at build time, for an address with this in place of the key, and
 * `rewrites` in next.config.ts sends every other one there.
 */
export const ANY = "_";

/** The addresses with a key in them. */
export const KEYED_PAGES = [
  "/spaces/:key",
  "/spaces/:key/board",
  "/spaces/:key/settings",
  "/issues/:key",
  "/chefs/:id",
  "/settings/:section",
];
