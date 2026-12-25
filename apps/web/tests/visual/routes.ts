/**
 * The dashboard routes the suites in this directory cover.
 *
 * A shared module rather than a list inlined in the one spec that reads it
 * today, because this directory has held more than one suite over the same set
 * and will again: when it did, keeping the lists apart failed quietly in one
 * direction — a sixteenth route got added to one file and was simply never
 * checked by the other. That is the blind spot #1142 was filed about. Add a
 * route here, and every suite in this directory picks it up.
 *
 * Not derived from `nav-config.ts`: that list deliberately omits `/profile` and
 * `/preferences`, and Chapter settings, which open from the member's menu at the
 * sidebar's foot, so it answers a different question again.
 */

export const DASHBOARD_ROUTES = [
  "/members",
  // `/alumni` now redirects into the Directory screen's Alumni tab (Wave 0 nav
  // restructure), so covering it would only re-test `/members` under a second
  // name. It is not in this list; the Alumni tab renders the same
  // `AlumniDirectory`.
  //
  // `/roles` likewise redirects into Settings → Roles (Chunk 07b, #538). That
  // surface is covered by `/settings`, and so are `/geofences`, `/reports`,
  // `/discord-import` and `/chat-admin`, which redirect to their pages in
  // Chapter settings (#3837). `/points`, `/service` and `/study` redirect to
  // the member's own panels on `/profile` (#5950), which is listed. `/tasks`
  // and `/activity` redirect to the Events screen's Tasks view since the flip
  // (#6460), which `/events` covers.
  "/events",
  "/rush",
  // `/backwork` redirects to Resources' Backwork view since the flip (#6460).
  "/documents",
  "/chat",
  // The Messages page (#5946): chat's panel with the conversation list.
  "/messages",
  "/profile",
  // `/preferences` redirects to `/settings` since the flip (#6460).
  "/settings",
] as const;

/**
 * The pre-auth routes, which need their own suite rather than a place in the
 * list above: the floor suite asserts each route did **not** end up on
 * `/sign-in`, and for these that is backwards, so each carries the URL it lands
 * on. What a signed-out visitor sees is what the sessionless harness draws.
 *
 * `/join`, `/found` and `/welcome` need a session (`README.md` in this
 * directory).
 */
export const PRE_AUTH_ROUTES = [
  // `/` is a gate since 2026-11-05: signed out, it redirects to the form.
  { route: "/", expectUrl: /\/sign-in$/ },
  { route: "/sign-in", expectUrl: /\/sign-in$/ },
  // `/sign-up` and `/no-access` redirect since the flip (#6460): the first
  // to `/sign-in`, which is listed; the second into the app.
] as const;
