/**
 * The production dashboard origin, as `invite-token`'s `PRODUCTION_APP_ORIGIN`
 * (the spec pins the two together). Written out rather than imported because
 * scripts load this file by path with Node's type stripping, which can't
 * resolve an extensionless import.
 */
const PRODUCTION_ORIGIN = "https://app.frapp.live";

/**
 * Where the native app lives, and how a web page sends someone to it (#4002):
 * an invite link's hand-off on web `/join`, and the phone dashboard's Get the
 * app card.
 *
 * The identifiers are permanent (`spec/ui/brand-identity.md`): the iOS bundle id
 * and the Android package are both `live.frapp.mobile`, the scheme is `frapp://`,
 * and the App Store id is App Store Connect's Apple ID for the app
 * (`apps/mobile/eas.json` → `submit.production.ios.ascAppId`). One home, so the
 * web's invite hand-off (`apps/web/components/auth/app-handoff.tsx`), its Get
 * the app card (`apps/web/components/layout/get-the-app-card.tsx`), the API's
 * update screen default and the app-link files can't name different apps.
 */

export const NATIVE_APP_ID = "live.frapp.mobile";
export const NATIVE_APP_SCHEME = "frapp";
export const APP_STORE_APP_ID = "6812025642";

export type NativePlatform = "ios" | "android";

/** One installed app a web page or a link can open. */
export interface NativeApp {
  /** The iOS bundle id, which is also the Android package. */
  id: string;
  /** The URL scheme the app registers (`frapp://`). */
  scheme: string;
  /** The name on the phone's home screen, for an "Open in …" button. */
  name: string;
  /**
   * Where a phone installs this app, per platform, or null where no link is
   * known yet. The one default for the web's Get the app buttons
   * (`apps/web/lib/app-install.ts`) and the API's update screen
   * (`client-policy.service.ts`); `MOBILE_UPDATE_URL_*` and
   * `NEXT_PUBLIC_*_INSTALL_URL` only override it.
   */
  installUrls: Readonly<Record<NativePlatform, string | null>>;
}

/**
 * The store listings. During the beta the iOS app is on TestFlight and the
 * Android app on Play's internal track, so these open for testers only until
 * each store lists the app publicly.
 */
export const STORE_LISTING_URLS: Readonly<Record<NativePlatform, string>> = {
  ios: `https://apps.apple.com/app/id${APP_STORE_APP_ID}`,
  android: `https://play.google.com/store/apps/details?id=${NATIVE_APP_ID}`,
};

/** The store app, which runs against production. */
export const PRODUCTION_NATIVE_APP: NativeApp = Object.freeze({
  id: NATIVE_APP_ID,
  scheme: NATIVE_APP_SCHEME,
  name: "Frapp",
  installUrls: STORE_LISTING_URLS,
});

/**
 * The side-by-side staging app (2026-11-13), which runs against staging. Its
 * identity is built in `apps/mobile/app.config.js` (`STAGING_IDENTITY`), and
 * `app.config.spec.ts` holds the two to the same values.
 */
export const STAGING_NATIVE_APP: NativeApp = Object.freeze({
  id: "live.frapp.mobile.staging",
  scheme: "frapp-staging",
  name: "Frapp Staging",
  // No links in this public repository (Paul, 2026-12-07): Frapp Staging's
  // TestFlight and Play tester links are staging settings
  // (`MOBILE_UPDATE_URL_IOS` / `MOBILE_UPDATE_URL_ANDROID` in staging's
  // Infisical). Null here still keeps a staging page or update screen from
  // falling back to the store app's listing.
  installUrls: Object.freeze({ ios: null, android: null }),
});

/**
 * The app a dashboard origin belongs to (2026-11-17). Each environment's web
 * hands off to its own environment's app: `app.frapp.live` to the store app,
 * every other origin (`app.staging.frapp.live`, a preview, a laptop) to the
 * staging app. Before this, the staging web's "Open in Frapp" opened the
 * production app with a staging check-in code, which production refused.
 */
export function nativeAppForOrigin(
  origin: string | null | undefined,
): NativeApp {
  let parsed: string | null = null;
  try {
    parsed = origin ? new URL(origin).origin : null;
  } catch {
    parsed = null;
  }
  return parsed === PRODUCTION_ORIGIN
    ? PRODUCTION_NATIVE_APP
    : STAGING_NATIVE_APP;
}

/**
 * The paths on the dashboard origin the app claims as universal links (iOS)
 * and App Links (Android): the invite, and the event check-in code a phone's
 * camera reads (`./check-in-link`, 2026-11-13). Every other dashboard page
 * stays on the web (the phone dashboard suggests the app with a card it can
 * close). The web's `/.well-known` files publish these. iOS takes its paths
 * from the web's file, so a path added here reaches every iOS build with
 * `applinks:app.frapp.live` (0.11.0 on) at the next web deploy: add one only
 * once the installed builds have its route, or they open it on Chat home.
 * Android claims each path in `apps/mobile/app.json`'s `intentFilters`, which
 * is native, so a new Android path waits on the next native version
 * (`app.config.spec.ts` lists the ones waiting). The dashboard's other
 * addresses (`./web-addresses`), a message's link among them, wait on both:
 * the phone's `+native-intent` handler reads them (#6050), and when to claim
 * them is #6185.
 */
export const APP_LINK_PATHS = ["/join", "/check-in"] as const;

/**
 * Whether `url` is on one of `origins` (a caller's dashboard origin). The one
 * origin check behind every reader of the app's own links (`appLinkParams`,
 * `./frapp-link`, and the phone's `lib/links/web-address-link.ts`), so they
 * agree on which links are the app's own. An origin that doesn't parse
 * matches nothing.
 */
export function isOnOneOfOrigins(
  url: URL,
  origins: readonly string[],
): boolean {
  return origins.some((origin) => {
    try {
      return new URL(origin).origin === url.origin;
    } catch {
      return false;
    }
  });
}

/**
 * The search parameters of `raw` when it is a link to `path` on one of
 * `origins` (a caller's dashboard origin), or null for any other text. The
 * matcher behind the single-path app-link parsers (`./check-in-link`).
 */
export function appLinkParams(
  raw: string,
  origins: readonly string[],
  path: string,
): URLSearchParams | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!isOnOneOfOrigins(url, origins)) return null;
  if (url.pathname.replace(/\/+$/, "") !== path) return null;
  return url.searchParams;
}

/**
 * The phone a user agent belongs to, or null for anything else.
 *
 * Phones only. An iPad's Safari reports itself as a Mac, and an Android tablet
 * leaves `Mobile` out of its user agent, and both get the web as before. So
 * does every desktop.
 */
export function phonePlatform(
  userAgent: string | null | undefined,
): NativePlatform | null {
  if (typeof userAgent !== "string") return null;
  if (/\b(iPhone|iPod)\b/.test(userAgent)) return "ios";
  if (/\bAndroid\b/.test(userAgent) && /\bMobile\b/.test(userAgent)) {
    return "android";
  }
  return null;
}

/**
 * The link that opens an invite in the installed app.
 *
 * iOS opens the app's own scheme, which the app routes to its join step
 * (`spec/ui/mobile/navigation.md`). With no app installed Safari refuses it, so
 * the page that offers it also offers the store.
 *
 * Android uses Chrome's `intent:` form with the package named: with the app
 * installed it opens the same `frapp://join` route, and without it Chrome
 * opens the app's Play listing instead of failing.
 */
export function openInAppUrl(
  platform: NativePlatform,
  token: string,
  app: NativeApp = PRODUCTION_NATIVE_APP,
): string {
  return appUrl(platform, `join?token=${encodeURIComponent(token)}`, app);
}

/**
 * The one shape of a link into the app: `<scheme>://<route>` on iOS, Chrome's
 * `intent:` form naming the package on Android. `app` is the environment's
 * app ({@link nativeAppForOrigin}); the store app when left out.
 */
export function appUrl(
  platform: NativePlatform,
  route: string,
  app: NativeApp = PRODUCTION_NATIVE_APP,
): string {
  if (platform === "android") {
    return `intent://${route}#Intent;scheme=${app.scheme};package=${app.id};end`;
  }
  return `${app.scheme}://${route}`;
}

/**
 * The link that opens the installed app at its home, with no invite: the
 * phone dashboard's Get the app card. Android's `intent:` form opens Play when
 * the app is missing; iOS's scheme is refused without it, so the card offers
 * the store beside it.
 */
export function openAppUrl(
  platform: NativePlatform,
  app: NativeApp = PRODUCTION_NATIVE_APP,
): string {
  return appUrl(platform, "", app);
}

/**
 * The query mark the app adds to a dashboard page it opens in its in-app
 * browser (the setup list's web-only steps). That browser has a phone's user
 * agent, so without it the dashboard would tell someone already using the app
 * to get it.
 */
export const OPENED_FROM_APP_KEY = "from";
export const OPENED_FROM_APP_VALUE = "app";

/**
 * The notice a staging whose chapter moved to production shows (#7334), in
 * the same words on Frapp Staging (`client-policy-gate.tsx`) and the staging
 * web and desktop (`apps/web/frapp/root/app-moved.tsx`). The API says when:
 * `moved` on `GET /v1/client-policy`, set by one staging switch
 * (`docs/ops/database/chapter-move.md` § Locking staging). Each app draws it
 * full screen with no way past it, because a member who kept using the old
 * app would be posting into a copy nobody reads.
 */
export const APP_MOVED_WORDS = {
  title: "Frapp has moved",
  line: "Your chapter is on the real Frapp app now. Get it and sign in with the same account you use here.",
  /** The phone's one button, to the store app's listing. */
  getApp: "Get Frapp",
  /** The web's main link, to the production dashboard. */
  openWeb: "Open Frapp",
  /** Before the web's install links, which are `places`, in that order. */
  orGet: "Or get the app for",
  places: {
    ios: "iPhone",
    android: "Android",
    windows: "Windows",
    mac: "Mac",
  },
  noLink: "Search for Frapp in your app store.",
  linkFailed: "Couldn't open the link. Search for Frapp in your app store.",
} as const;
