/**
 * The new Frapp's addresses, as the shell and the gate read them. A page
 * joins the new tree by its folder under `app/(frapp)/x/` and its line in
 * `NEW_FRAPP_ROUTES` (`preview.js`); this file says which of them a council's
 * space serves and which the welcome rule leaves alone.
 */

/** Where the app opens, and where a page the space doesn't serve sends you. */
export const HOME_PATH = "/messages";

/**
 * The pages a council's space serves (#5933): chat and Messages, New (in
 * today's app a council's opens its home; the new tree's draws New without
 * Frapp Intelligence until a council's home is built), the Directory, Settings, your own
 * profile and What's new. Every other page reads a chapter route the API
 * refuses a council. The current app's list is `COUNCIL_ROUTES`
 * (`components/layout/council-route-gate.tsx`), at its own addresses; a
 * council's Chapters page has no page in the new tree yet (Stage 3, #6440).
 */
export const COUNCIL_ROUTES = [
  "/chat",
  "/messages",
  "/ask",
  "/members",
  "/settings",
  // Today's own settings, where an outside sign-in comes back to the new
  // Settings' Linked apps and Account (`PREFERENCES_RETURNS` in
  // `preview.js`, 3F3 #7445): the gate reads the browser's address, not the
  // page the rewrite serves, so without this a council account is sent home
  // before the page spends the return.
  "/preferences",
  "/profile",
  "/whats-new",
  "/gallery",
] as const;

/** Pages only a council's space serves. None is built yet. */
export const COUNCIL_ONLY_ROUTES: readonly string[] = [];

/**
 * Pages the welcome rule leaves alone: Settings, where Stripe's checkout
 * and a founder's setup land, as in the current app.
 */
export const WELCOME_QUIET_ROUTES = ["/settings"] as const;

/** The current app's pages a gate hands an account to (onboarding, Stage 4). */
export const JOIN_PATH = "/join";
export const WELCOME_PATH = "/welcome";
export const NO_ACCESS_PATH = "/no-access";
export const SIGN_IN_PATH = "/sign-in";
