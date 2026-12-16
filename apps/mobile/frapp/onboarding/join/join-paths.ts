/**
 * Joining's routes on the phone (Cutover 4.2, #6560): outside the new
 * Frapp's shell and its gate, in `app/(auth)/(frapp)/x/`, since an invite
 * shows before sign-in and the gate would send a joiner straight back here.
 * Today's `/join` and `/welcome` hand a previewer to them
 * (`app/(auth)/_layout.tsx`), and so does the new Frapp's gate.
 */
export const JOIN_FLOW_PATH = "/x/join";
export const WELCOME_FLOW_PATH = "/x/welcome";

/**
 * Sign-in and the Terms prompt on the phone (Cutover 4.6, #6564): beside
 * joining, outside the shell and its gate, since both show before the app.
 * Today's `/sign-in` and `/terms` hand the new look to them
 * (`app/(auth)/_layout.tsx`).
 */
export const SIGN_IN_FLOW_PATH = "/x/sign-in";
export const TERMS_FLOW_PATH = "/x/terms";

/**
 * Whether an answer of `new` on `pathname` latches the flow. Sign-in and the
 * Terms prompt (today's and the new Frapp's) do not (#6564 review): they are
 * not joining, and a latch set there would keep an account whose switch is
 * off in the new join and welcome for the rest of the run, since only
 * reaching a chapter ends it. A flow that was already joining stays latched.
 */
export function latchesJoinFlow(pathname: string): boolean {
  return ![
    "/sign-in",
    "/terms",
    SIGN_IN_FLOW_PATH,
    TERMS_FLOW_PATH,
  ].includes(pathname);
}

/**
 * The founder's path on the phone (Cutover 4.4, #6562): one route, its five
 * screens as state (`FOUND_STEPS` in `@repo/hooks/founding`). Founding flips
 * the account's membership count to 1 mid-flow, so every gate spares this
 * path by its exact name, as it spares today's `/create-chapter`
 * (`app/(auth)/_layout.tsx`, `lib/onboarding/use-onboarding-redirect.ts`);
 * a sibling route for the later screens would be yanked into the app.
 */
export const FOUND_FLOW_PATH = "/x/found";

/**
 * Which chapter to open, on the phone's new tree: the account's chapters,
 * for a member of several with none chosen (the gate's `choose-chapter`).
 * Today's `/chapter-picker` keeps working beside it.
 */
export const CHOOSE_CHAPTER_PATH = "/x/chapters";

/**
 * Back on a new phone (Cutover 4.6, #6564): Welcome back, then
 * Notifications, for a member whose account this phone has never held. The
 * new Frapp's gate sends them here (`welcome-back`).
 */
export const WELCOME_BACK_PATH = "/x/welcome-back";

/**
 * The new Frapp's routes in `(auth)` that every gate lets stand, whatever
 * it says, as it lets today's `/create-chapter` and `/chapter-picker`
 * stand: founding changes the gate's answer under the founder, and choosing
 * a chapter and Welcome back are reached on purpose.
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
export const BID_FLOW_PATH = "/x/bid";
export const BID_CONFIRM_PATH = "/x/bid-confirm";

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
