/**
 * The new Frapp's addresses, as the shell and the gate read them. A page
 * joins the new tree by its folder under `app/(frapp)/x/` and its line in
 * `NEW_FRAPP_ROUTES` (`preview.js`); this file says which of them a council's
 * space serves and which the welcome rule leaves alone.
 */

/** Where the app opens, and where a page the space doesn't serve sends you. */
export const HOME_PATH = "/messages";

/**
 * The pages a council's space serves (#5933): chat and Messages, its
 * Chapters (its home, 3H step 3, #7695), New (drawn without Frapp
 * Intelligence for a council), the Directory, Settings, your own profile and
 * What's new. Every other page reads a chapter route the API refuses a
 * council. The current app's list is `COUNCIL_ROUTES`
 * (`components/layout/council-route-gate.tsx`), at its own addresses.
 */
export const COUNCIL_ROUTES = [
  "/chat",
  "/messages",
  "/chapters",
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

/**
 * Pages only a council's space serves: its Chapters (#7695), which reads
 * `GET /v1/council/chapters`, a council route a chapter is refused. A
 * chapter that lands there is sent home.
 */
export const COUNCIL_ONLY_ROUTES: readonly string[] = ["/chapters"];

/**
 * Pages the welcome rule leaves alone: Settings, where Stripe's checkout
 * and a founder's setup land, as in the current app.
 */
export const WELCOME_QUIET_ROUTES = ["/settings"] as const;

/**
 * The pages a gate hands an account to (onboarding, Stage 4). Joining
 * (`/join`) and the steps after it (`/welcome`) are the new tree's since
 * Cutover 4.2 (#6560), and founding a chapter (`/found`, `FOUND_PATH`)
 * since 4.4 (#6562), outside the shell and its gate, so none needs a line
 * in `COUNCIL_ROUTES` or `WELCOME_QUIET_ROUTES`. Sign-in (`/sign-in`,
 * Cutover 4.6, #6564) is the new tree's too, outside the shell on the same
 * terms (`SIGN_IN_ROUTES` in `preview.js`). No one is handed to `/no-access`
 * any more: the gate draws No access yet in place (#6459), and the flip
 * redirects today's address (`AUTH_FLIP_MAP`).
 */
export const JOIN_PATH = "/join";
/** Start a council (#7695): the new tree's page outside the shell, at today's address. */
export const START_COUNCIL_PATH = "/start-council";
export const WELCOME_PATH = "/welcome";
/** The founder's path (Cutover 4.4, #6562): one spelling, the phone's too. */
export { FOUND_PATH } from "@repo/hooks/founding";
export const NO_ACCESS_PATH = "/no-access";
export const SIGN_IN_PATH = "/sign-in";
