/**
 * Vercel production (`VERCEL_ENV=production`) inlines `NEXT_PUBLIC_APP_URL`
 * into Sign in and the `/join` redirect, and `NEXT_PUBLIC_API_URL` into the
 * waitlist form. A staging app origin would 500 every request
 * (`assertProductionAppOrigin` at render); a staging API would quietly send
 * production sign-ups to staging. So the build refuses a set value that is not
 * the production origin, and an unset API URL (below).
 *
 * Preview (`DEPLOY_TARGET: preview`) and CI `web-production-build` leave
 * `VERCEL_ENV` unset and skip this. Do not import `@repo/validation` from
 * `next.config.js` — that package's `"import"` is TypeScript source.
 * The string below is the same value the package exports; the spec pins them.
 */

export const PRODUCTION_APP_ORIGIN = "https://app.frapp.live";
export const PRODUCTION_API_ORIGIN = "https://api.frapp.live";

/**
 * @param {string} name
 * @param {string} origin
 * @param {unknown} value
 */
function assertOrigin(name, origin, value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} must be ${origin} in production (got empty).`);
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`${name} must be ${origin} in production (got unparseable).`);
  }
  url.username = "";
  url.password = "";
  if (url.origin !== origin) {
    throw new Error(
      `${name} must be ${origin} in production (got ${url.protocol}//${url.host}).`,
    );
  }
}

/**
 * The app URL may be unset (it falls back to the production app at request
 * time). The API URL may not: the waitlist form has no fallback that would
 * reach production, so an unset value would send every sign-up to
 * `localhost`.
 *
 * @param {{
 *   vercelEnv?: string | null,
 *   appUrl?: string | null,
 *   apiUrl?: string | null,
 * }} [input]
 */
export function assertProductionLandingAppEnv(input = {}) {
  if (input.vercelEnv !== "production") return;
  if (input.appUrl != null) {
    assertOrigin("NEXT_PUBLIC_APP_URL", PRODUCTION_APP_ORIGIN, input.appUrl);
  }
  assertOrigin("NEXT_PUBLIC_API_URL", PRODUCTION_API_ORIGIN, input.apiUrl);
}
