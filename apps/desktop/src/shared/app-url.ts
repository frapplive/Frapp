/**
 * Which web app the shell loads (ADR-29 decision 3).
 *
 * A build opens its own environment's web app (`variant.ts`): Frapp opens
 * production and Frapp Staging opens staging. An installed app opens nothing
 * else, so a stray flag or a link can never point a member's app at another
 * site, and a sign-in started in one app can't come back to the other. An
 * unpackaged `npm start` may also be pointed, with `--app-url=` or
 * `FRAPP_DESKTOP_APP_URL`, at the other environment or at `localhost:3000`
 * (the web dev server).
 */
import { VARIANTS, type Variant } from "./variant";

const RELEASE_ORIGINS = [VARIANTS.production.origin, VARIANTS.staging.origin];
const DEV_ORIGINS = ["http://localhost:3000"];

const APP_URL_FLAG = "--app-url=";
export const APP_URL_ENV = "FRAPP_DESKTOP_APP_URL";

/** The origins this build may load. */
function allowedOrigins(variant: Variant, isPackaged: boolean): readonly string[] {
  return isPackaged ? [variant.origin] : [...RELEASE_ORIGINS, ...DEV_ORIGINS];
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
