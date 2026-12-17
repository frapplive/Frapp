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

/**
 * A bid's page and the paper bid's confirm (Cutover 4.3, #6561): beside
 * joining, for the same reasons. A bid shows before sign-in, and a yes
 * joins, so the welcome that follows plays on the bid's own route.
 */
export const BID_FLOW_PATH = "/bid";
export const BID_CONFIRM_PATH = "/bid-confirm";

/** The bid page, on a bid's link token when there is one. */
export function bidFlowPath(token?: string | null): string {
  return token
    ? `${BID_FLOW_PATH}?token=${encodeURIComponent(token)}`
    : BID_FLOW_PATH;
}

/** The paper bid's confirm, on its link token. */
export function bidConfirmPath(token: string): string {
  return `${BID_CONFIRM_PATH}?token=${encodeURIComponent(token)}`;
}

/** Whether `pathname` is a bid's page or the paper bid's confirm. */
export function isBidFlowPath(pathname: string): boolean {
  return pathname === BID_FLOW_PATH || pathname === BID_CONFIRM_PATH;
}

/** Whether `pathname` is one of joining's routes, a bid's included. */
export function isJoinFlowPath(pathname: string): boolean {
  return (
    pathname === JOIN_FLOW_PATH ||
    pathname === WELCOME_FLOW_PATH ||
    isBidFlowPath(pathname)
  );
}
