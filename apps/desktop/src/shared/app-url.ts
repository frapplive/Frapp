/**
 * Which web app the shell loads (ADR-29 decision 3).
 *
 * A build opens its own environment's web app (`variant.ts`): Frapp opens
 * production and Frapp Staging opens staging. An installed app opens nothing
 * else, so a stray flag or a link can never point a member's app at another
 * site, and a sign-in started in one app can't come back to the other. An
 * unpackaged `npm start` may also be pointed, with `--app-url=` or
 * `FRAPP_DESKTOP_APP_URL`, at `localhost:3000` (the web dev server).
 *
 * Never at the other environment, packaged or not: the web app on each
 * origin hands a browser sign-in back on that origin's scheme
 * (`apps/web/lib/desktop/bridge.ts`), so a shell opened on its twin's origin
 * could start a Google sign-in that returns to the other app. Staging has its
 * own run, `npm run start:staging`. A local web app hands back on Frapp's
 * scheme, so browser sign-in against `localhost` works from `npm start` only.
 */
import type { Variant } from "./variant";

const DEV_ORIGINS = ["http://localhost:3000"];

const APP_URL_FLAG = "--app-url=";
export const APP_URL_ENV = "FRAPP_DESKTOP_APP_URL";

/** The origins this build may load. */
function allowedOrigins(variant: Variant, isPackaged: boolean): readonly string[] {
  return isPackaged ? [variant.origin] : [variant.origin, ...DEV_ORIGINS];
}

/** `url`'s origin, or `null` when it does not parse. */
function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * The origin to load: the flag if given, else the environment variable, else
 * the variant's own. A requested value outside `allowedOrigins` falls back to
 * the variant's own rather than failing to start, and `rejected` says so, so
 * the caller can log it.
 */
export function resolveAppOrigin(input: {
  variant: Variant;
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  isPackaged: boolean;
}): { origin: string; rejected: string | null } {
  const own = input.variant.origin;
  const flag = input.argv.find((arg) => arg.startsWith(APP_URL_FLAG));
  const requested = flag ? flag.slice(APP_URL_FLAG.length) : input.env[APP_URL_ENV];
  if (!requested) return { origin: own, rejected: null };
  const origin = originOf(requested);
  if (origin && allowedOrigins(input.variant, input.isPackaged).includes(origin)) {
    return { origin, rejected: null };
  }
  return { origin: own, rejected: requested };
}

/**
 * What the window opens on launch: chat, not `/`. `/` is only a redirect, so
 * opening it cost every launch a hop before chat (#7463). Signed out, the
 * web app's proxy sends `/chat` to `/sign-in?redirectTo=/chat`, which comes
 * back to chat after sign-in.
 */
export function launchUrl(appOrigin: string): string {
  return new URL("/chat", appOrigin).toString();
}

/**
 * Chromium's net errors that mean the connection, not the page: no network,
 * no DNS, refused, reset or timed out. Only these say the same address will
 * load once the computer is back online.
 */
const CONNECTION_ERRORS: ReadonlySet<number> = new Set([
  -7, // TIMED_OUT
  -21, // NETWORK_CHANGED
  -100, // CONNECTION_CLOSED
  -101, // CONNECTION_RESET
  -102, // CONNECTION_REFUSED
  -105, // NAME_NOT_RESOLVED
  -106, // INTERNET_DISCONNECTED
  -109, // ADDRESS_UNREACHABLE
  -118, // CONNECTION_TIMED_OUT
  -137, // NAME_RESOLUTION_FAILED
]);

/**
 * What the offline page's Try again loads. The address that failed, so a
 * member offline on a channel comes back to it, when all three hold: it is
 * on the web app, it failed for want of a connection (a page that fails by
 * itself, a redirect loop say, would fail again and keep the member on the
 * offline page), and it is not a sign-in hand-off under `/auth/`, whose
 * one-time code the failed load may already have spent. Else the launch
 * address.
 */
export function retryUrl(failedUrl: string, appOrigin: string, errorCode: number): string {
  let url: URL;
  try {
    url = new URL(failedUrl);
  } catch {
    return launchUrl(appOrigin);
  }
  const retry =
    url.origin === appOrigin &&
    CONNECTION_ERRORS.has(errorCode) &&
    !url.pathname.startsWith("/auth/");
  return retry ? failedUrl : launchUrl(appOrigin);
}
