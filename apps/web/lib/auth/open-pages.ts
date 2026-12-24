/**
 * The pages that open signed out, as their folders under `app/(frapp)/` name
 * them: the public pages, the council pages that ask for a sign-in
 * themselves, and the desktop app's hand-off. Every other address needs a
 * session, one the app has no page for included, so a page left out of this
 * list goes to sign-in instead of drawing an app that can't load (#8155).
 *
 * `proxy.ts` reads it for a request and `rejected-session.ts` for a tab that
 * is already open. `tests/proxy.spec.ts` holds it to the folders.
 */
export const OPEN_PAGES = [
  "/bid",
  "/check-in",
  "/council-review",
  "/desktop-sign-in",
  "/event-code/[key]",
  "/f/[slug]",
  "/recruitment/confirm",
  "/school",
  "/withdraw",
] as const;

const OPEN_PATTERNS = OPEN_PAGES.map(
  (page) => new RegExp(`^${page.replace(/\[\w+\]/g, "[^/]+")}/?$`),
);

export function isOpenPage(pathname: string): boolean {
  return OPEN_PATTERNS.some((pattern) => pattern.test(pathname));
}
