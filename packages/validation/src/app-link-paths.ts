import { WEB_ADDRESSES } from "./web-addresses";

/**
 * Which `https://app.frapp.live` links open the phone app instead of the
 * browser: universal links on iOS, App Links on Android (#4002, #6050).
 *
 * The invite and the check-in code are claimed by name. A dashboard page is
 * claimed because the shared address table (`./web-addresses`) gives it a phone
 * screen, so a page that gains one is claimed with it and nobody has to
 * remember this file (Paul, 2026-11-28: every Frapp link the app has a screen
 * for opens the app). A web-only page has no phone screen and is never here.
 *
 * iOS reads the list from the web's `/.well-known/apple-app-site-association`
 * (`apps/web/lib/app-links.ts`), so a new path needs no app build: it reaches
 * iPhones as each one next reads that file, which Apple says is about weekly.
 * Android's list is an intent filter in `apps/mobile/app.json`, which is in the
 * binary, so a new path waits on the next native version:
 * `apps/mobile/app.config.spec.ts` lists the ones waiting and fails once a
 * version leaves them out.
 *
 * A claimed page's address has to open something in the app whatever its query
 * holds, because the browser never sees it: `apps/mobile/lib/links/system-link.ts`
 * opens the nearest screen when no screen reads the whole address.
 *
 * iOS gives a claim to every installed build, whether or not it has the screen.
 * A build from before the page's screen, or a fresh install that hasn't taken
 * its first update yet, opens the not-found screen for it. So before giving a
 * page a phone screen here, check which builds members still run.
 */

/**
 * Pages with a phone screen that stay in the browser all the same, and why.
 * Google, Discord, Apple and Stripe send a member back to these in the middle
 * of something the browser started, and the phone can read few of the addresses
 * under them.
 */
export const PAGES_KEPT_ON_THE_WEB: Readonly<Record<string, string>> = {
  "/settings":
    "Linked accounts and payments started in the browser come back here, and most of its pages have no phone address",
  "/preferences":
    "The old address of Settings: outside sign-ins started in the browser come back here",
};

/** The dashboard pages the app claims, as the address table writes them. */
export const DASHBOARD_APP_LINK_PATHS: readonly string[] = WEB_ADDRESSES.filter(
  (row) => row.phone !== null && !(row.path in PAGES_KEPT_ON_THE_WEB),
).map((row) => row.path);

/** Every path on the dashboard's origin the app claims. */
export const APP_LINK_PATHS: readonly string[] = [
  "/join",
  "/check-in",
  ...DASHBOARD_APP_LINK_PATHS,
];
