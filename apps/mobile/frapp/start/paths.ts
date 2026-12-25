/**
 * The phone's routes before the app, in `app/(auth)/`: outside the shell and
 * its gate, since an invite shows before anyone has signed in, and the gate
 * would send someone with no chapter straight back here. The `(auth)` gate and
 * the app's gate hand an account to them.
 */

/** The house, and every way in. */
export const SIGN_IN_FLOW_PATH = "/sign-in";
/** Find your chapter; with a token, an invite's own house. */
export const JOIN_FLOW_PATH = "/join";
/** A member's name, where it was never given, and notifications. */
export const WELCOME_FLOW_PATH = "/welcome";
export const TERMS_FLOW_PATH = "/terms";
/** Which chapter to open, for an account in several with none chosen. */
export const CHOOSE_CHAPTER_PATH = "/chapters";

/**
 * Starting a chapter: one route, its steps as state. Starting one flips the
 * account's membership count to 1 on the way, so every gate spares this path
 * by its exact name (`app/(auth)/_layout.tsx`,
 * `lib/onboarding/use-onboarding-redirect.ts`); a route of its own for the
 * later steps would be pulled into the app.
 */
export const FOUND_FLOW_PATH = "/found";

/** Starting a council: one route, like starting a chapter, for the same reason. */
export const START_COUNCIL_FLOW_PATH = "/start-council";

/**
 * What a council event's code opens (#8909). It stands before every gate:
 * whoever scans may be signed out, in no chapter, or new to the Terms.
 */
export const COUNCIL_CHECK_IN_FLOW_PATH = "/council-check-in";

/** Their last button accepts the Terms, so the prompt for them stands aside. */
export const TERMS_ACCEPTING_PATHS: readonly string[] = [
  FOUND_FLOW_PATH,
  START_COUNCIL_FLOW_PATH,
];

/** Reached on purpose, so every answer the gate gives lets them stand. */
export const DELIBERATE_START_PATHS: readonly string[] = [
  ...TERMS_ACCEPTING_PATHS,
  CHOOSE_CHAPTER_PATH,
];

/** The invite's own house when there is one, else Find your chapter. */
export function joinFlowPath(token?: string | null): string {
  return token
    ? `${JOIN_FLOW_PATH}?token=${encodeURIComponent(token)}`
    : JOIN_FLOW_PATH;
}

/** Whether `pathname` is one of joining's routes. */
export function isJoinFlowPath(pathname: string): boolean {
  return pathname === JOIN_FLOW_PATH || pathname === WELCOME_FLOW_PATH;
}

/** Whether `pathname` is one of `app/(auth)`'s own screens, outside the app. */
export function isBeforeAppPath(pathname: string): boolean {
  return (
    pathname === SIGN_IN_FLOW_PATH ||
    pathname === TERMS_FLOW_PATH ||
    pathname === COUNCIL_CHECK_IN_FLOW_PATH ||
    isJoinFlowPath(pathname) ||
    DELIBERATE_START_PATHS.includes(pathname)
  );
}
