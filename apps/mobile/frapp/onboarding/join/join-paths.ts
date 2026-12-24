/**
 * Joining's routes on the phone (Cutover 4.2, #6560): outside the shell
 * and its gate, in `app/(auth)/`, since an invite shows before sign-in and
 * the gate would send a joiner straight back here. The `(auth)` gate and
 * the app's gate hand an account to them.
 */
export const JOIN_FLOW_PATH = "/join";
export const WELCOME_FLOW_PATH = "/welcome";

/**
 * Sign-in and the Terms prompt on the phone (Cutover 4.6, #6564): beside
 * joining, outside the shell and its gate, since both show before the app.
 */
export const SIGN_IN_FLOW_PATH = "/sign-in";
export const TERMS_FLOW_PATH = "/terms";

/**
 * The founder's path on the phone (Cutover 4.4, #6562): one route, its five
 * screens as state (`FOUND_STEPS` in `@repo/hooks/founding`). Founding flips
 * the account's membership count to 1 mid-flow, so every gate spares this
 * path by its exact name (`app/(auth)/_layout.tsx`,
 * `lib/onboarding/use-onboarding-redirect.ts`);
 * a sibling route for the later screens would be yanked into the app.
 */
export const FOUND_FLOW_PATH = "/found";

/**
 * Which chapter to open: the account's chapters, for a member of several
 * with none chosen (the gate's `choose-chapter`).
 */
export const CHOOSE_CHAPTER_PATH = "/chapters";

/**
 * Back on a new phone (Cutover 4.6, #6564): Welcome back, then
 * Notifications, for a member whose account this phone has never held. The
 * new Frapp's gate sends them here (`welcome-back`).
 */
export const WELCOME_BACK_PATH = "/welcome-back";

/**
 * What a council event's code opens (#8909). It stands before every gate:
 * whoever scans may be signed out, in no chapter, or new to the Terms.
 */
export const COUNCIL_CHECK_IN_FLOW_PATH = "/council-check-in";

/**
 * The routes in `(auth)` that every gate lets stand, whatever it says:
 * founding changes the gate's answer under the founder, and choosing a
 * chapter and Welcome back are reached on purpose.
 */
export const DELIBERATE_NEW_FRAPP_PATHS: readonly string[] = [
  FOUND_FLOW_PATH,
  CHOOSE_CHAPTER_PATH,
  WELCOME_BACK_PATH,
];

/** The join flow, on an invite when there is one. */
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
    DELIBERATE_NEW_FRAPP_PATHS.includes(pathname)
  );
}
