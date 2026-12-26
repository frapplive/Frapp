import {
  assertHttpsJoinOrigin,
  assertProductionAppOrigin,
  PRODUCTION_APP_ORIGIN,
} from "@repo/validation";

/**
 * Builds the landing site's links into the web app.
 *
 * Sign in goes to the web app's Supabase Auth screen, and the site's main
 * button to the page where a chapter, or on Councils a council, is started.
 * The web app (`apps/web`) exposes `/sign-in`, `/found` and `/start-council`;
 * there is no `/login` or `/sign-up` route and no redirect bridging one, so
 * each target must match the real route exactly (see
 * `spec/product/surfaces.md`).
 */

const DEFAULT_APP_BASE_URL = PRODUCTION_APP_ORIGIN;

const SIGN_IN_PATH = "/sign-in";
const START_PATH = "/found";
const START_COUNCIL_PATH = "/start-council";
const SUGGESTIONS_PATH = "/suggestions";
/** A chapter's plan, with the link it brings other chapters in by. */
const CHAPTER_PLAN_PATH = "/settings/chapter/billing";
const JOIN_PATH = "/join";

export interface AuthUrls {
  loginUrl: string;
  /** Where a chapter is started. Signed out, the app signs you in on the way. */
  startUrl: string;
  /** Where a council is started. */
  startCouncilUrl: string;
  /** The suggestions board (#8869), which any Frapp account can read. */
  suggestionsUrl: string;
  /** The chapter's plan, where its link to bring in another one is. */
  chapterPlanUrl: string;
}

type JoinSearch =
  | string
  | URLSearchParams
  | Record<string, string | string[] | undefined>
  | null
  | undefined;

export interface LandingRuntimeEnv {
  /** `VERCEL_ENV`: `production` on the deployed site, unset in a local build. */
  vercelEnv?: string | null;
}

function vercelEnvOf(runtime: LandingRuntimeEnv): string | undefined {
  return runtime.vercelEnv !== undefined
    ? (runtime.vercelEnv ?? undefined)
    : process.env.VERCEL_ENV;
}

function isParseableAbsoluteHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}

/**
 * `??` only treats `null`/`undefined` as missing. Infisical and Vercel both
 * accept an empty string for a defined key, and a scheme-less host is a
 * common paste. Those used to reach `new URL` and 500 `/` (#1777).
 *
 * A parseable `http(s)` origin is returned as-is — loopback included — so this is a parse floor, not an origin fence. Production
 * origin checks run on the resolved value.
 */
function resolveAppBaseUrl(rawAppBaseUrl?: string | null): string {
  if (typeof rawAppBaseUrl !== "string") {
    return DEFAULT_APP_BASE_URL;
  }
  const trimmed = rawAppBaseUrl.trim();
  if (!isParseableAbsoluteHttpUrl(trimmed)) {
    return DEFAULT_APP_BASE_URL;
  }
  return trimmed;
}

function assertProductionLandingAppOrigin(
  appBaseUrl: string,
  runtime: LandingRuntimeEnv,
): void {
  if (vercelEnvOf(runtime) !== "production") return;
  try {
    assertProductionAppOrigin(appBaseUrl, "NEXT_PUBLIC_APP_URL");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      detail.startsWith("NEXT_PUBLIC_APP_URL")
        ? detail
        : `NEXT_PUBLIC_APP_URL: ${detail}`,
    );
  }
}

/**
 * @param rawAppBaseUrl typically `process.env.NEXT_PUBLIC_APP_URL`. Defaults to
 *   the production app origin when the value is null, undefined, blank,
 *   whitespace, or not a parseable absolute `http(s)` URL (#1777).
 *
 *   The auth path is absolute, so `new URL` keeps the base's origin and
 *   discards its path, query and fragment. Keep it absolute: made
 *   relative, it would resolve against the base's path instead, which
 *   `auth-urls.spec.ts`'s multi-segment case is there to catch.
 */
export function buildAuthUrls(
  rawAppBaseUrl?: string | null,
  runtime: LandingRuntimeEnv = {},
): AuthUrls {
  const appBaseUrl = resolveAppBaseUrl(rawAppBaseUrl);
  assertProductionLandingAppOrigin(appBaseUrl, runtime);

  return {
    loginUrl: authUrl(SIGN_IN_PATH, appBaseUrl),
    startUrl: authUrl(START_PATH, appBaseUrl),
    startCouncilUrl: authUrl(START_COUNCIL_PATH, appBaseUrl),
    suggestionsUrl: authUrl(SUGGESTIONS_PATH, appBaseUrl),
    chapterPlanUrl: authUrl(CHAPTER_PLAN_PATH, appBaseUrl),
  };
}

/**
 * The auth URLs for this deploy, read from its own environment. Every landing
 * page that draws the storefront header calls this, so the env it reads and
 * the runtime it passes are written once (#3817).
 */
export function landingAuthUrls(): AuthUrls {
  return buildAuthUrls(process.env.NEXT_PUBLIC_APP_URL, {
    vercelEnv: process.env.VERCEL_ENV,
  });
}

/**
 * Marketing `/join` is not a landing page. Officers mint
 * `app.frapp.live/join?token=…`; people still type or paste the apex host.
 * Forward to the web app origin with the query intact so a still-valid
 * token does not 404 on `frapp.live`.
 */
export function buildJoinUrl(
  rawAppBaseUrl?: string | null,
  search?: JoinSearch,
  runtime: LandingRuntimeEnv = {},
): string {
  const appBaseUrl = resolveAppBaseUrl(rawAppBaseUrl);
  const url = new URL(authUrl(JOIN_PATH, appBaseUrl));
  // Refuse before copying the invite query: an http: Location would put the
  // token on the wire in the clear. Loopback http is local Infisical APP_URL.
  try {
    assertHttpsJoinOrigin(url);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`NEXT_PUBLIC_APP_URL: ${detail}`);
  }
  assertProductionLandingAppOrigin(appBaseUrl, runtime);
  applyJoinSearch(url, search);
  return url.toString();
}

/**
 * Joins an absolute auth path onto `base`, dropping any userinfo the base
 * carries. `new URL` preserves userinfo, so a credentialed base would put
 * `https://user:pass@…` into a CTA `href` that is server-rendered into public
 * HTML.
 *
 * That href is the only way the value reaches a browser: client components are
 * handed the finished URL as a prop, so Next never inlines `NEXT_PUBLIC_APP_URL` into a client
 * bundle. So a credential ever configured here was exposed in served HTML and
 * needs rotating — the `NEXT_PUBLIC_` prefix means "safe to expose", not
 * "was not exposed".
 *
 * Stripping is chosen over the two alternatives, neither free: throwing would
 * 500 the homepage from a server component, and falling back to the default
 * would hide a misconfigured value. The cost is that a
 * basic-auth-gated base now yields CTAs that 401 instead of authenticating,
 * with nothing logged. No such base is configured (`frapp-internal/services/vercel.mdx`).
 * Blank / scheme-less bases are a different case — they never parse, so they
 * fall back in `resolveAppBaseUrl` before this helper runs (#1777).
 */
function authUrl(path: string, base: string): string {
  const url = new URL(path, base);
  url.username = "";
  url.password = "";
  return url.toString();
}

function applyJoinSearch(url: URL, search: JoinSearch): void {
  if (search == null || search === "") return;
  if (typeof search === "string") {
    url.search = search.startsWith("?") ? search.slice(1) : search;
    return;
  }
  if (search instanceof URLSearchParams) {
    url.search = search.toString();
    return;
  }
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (item === "") continue;
      url.searchParams.append(key, item);
    }
  }
}
