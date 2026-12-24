/**
 * Vercel production (`VERCEL_ENV=production`) inlines `NEXT_PUBLIC_APP_URL`
 * into every link to the web app and the `/join` redirect. A staging app
 * origin would 500 every request (`assertProductionAppOrigin` at render), so
 * the build refuses a set value that is not the production origin.
 *
 * Preview (`DEPLOY_TARGET: preview`) and CI `web-production-build` leave
 * `VERCEL_ENV` unset and skip this. Do not import `@repo/validation` from
 * `next.config.js` — that package's `"import"` is TypeScript source.
 * The string below is the same value the package exports; the spec pins them.
 */

export const PRODUCTION_APP_ORIGIN = "https://app.frapp.live";

/**
 * Unset is allowed: it falls back to the production app at request time.
 *
 * @param {{ vercelEnv?: string | null, appUrl?: string | null }} [input]
 */
export function assertProductionLandingAppEnv(input = {}) {
  if (input.vercelEnv !== "production" || input.appUrl == null) return;
  const refuse = (got) => {
    throw new Error(
      `NEXT_PUBLIC_APP_URL must be ${PRODUCTION_APP_ORIGIN} in production (got ${got}).`,
    );
  };
  const value = typeof input.appUrl === "string" ? input.appUrl.trim() : "";
  if (value === "") refuse("empty");
  if (!URL.canParse(value)) refuse("unparseable");
  const { origin, protocol, host } = new URL(value);
  if (origin !== PRODUCTION_APP_ORIGIN) refuse(`${protocol}//${host}`);
}
