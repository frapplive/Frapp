import { HOME_PATH } from "../../shell/places";
import { WELCOME_BACK_PATH } from "../join/join-paths";

/**
 * Where Welcome back hands the member on to (Cutover 4.6, #6564 review).
 * The gate replaces the route a member asked for with `/welcome-back`, so
 * a link carried through sign-in (an emailed event, a message's link) rides
 * along as `to`, and Continue finishes there instead of the chapter's
 * channel. The app's own landing (Chat with nothing named) carries nothing.
 */
export const WELCOME_BACK_TO_PARAM = "to";

/** Paths that are the app's own landing, not somewhere the member asked for. */
const LANDINGS = new Set(["/", HOME_PATH]);

/** The route the member asked for, as an address with its params. */
function addressOf(
  pathname: string,
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const each of Array.isArray(value) ? value : [value]) {
      if (each !== undefined) query.append(key, each);
    }
  }
  const search = query.toString();
  return search ? `${pathname}?${search}` : pathname;
}

/** Welcome back's route, carrying the route asked for when it names one. */
export function welcomeBackHref(
  pathname: string,
  params: Record<string, string | string[] | undefined>,
): string {
  const hasParams = Object.values(params).some((value) => value !== undefined);
  if (LANDINGS.has(pathname) && !hasParams) return WELCOME_BACK_PATH;
  const to = addressOf(pathname, params);
  return `${WELCOME_BACK_PATH}?${WELCOME_BACK_TO_PARAM}=${encodeURIComponent(to)}`;
}

/**
 * The `to` Welcome back was given, when it is one of the app's own routes:
 * never another app's address (a `//host` one included), and never Welcome
 * back again.
 */
export function welcomeBackReturn(raw: unknown): string | null {
  const to = Array.isArray(raw) ? raw[0] : raw;
  if (typeof to !== "string" || !/^\/(?![/\\])/.test(to)) return null;
  if (to === WELCOME_BACK_PATH || to.startsWith(`${WELCOME_BACK_PATH}?`)) {
    return null;
  }
  return to;
}
