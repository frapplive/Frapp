/**
 * Joining's routes on the phone (Cutover 4.2, #6560): outside the new
 * Frapp's shell and its gate, in `app/(auth)/(frapp)/x/`, since an invite
 * shows before sign-in and the gate would send a joiner straight back here.
 * Today's `/join` and `/welcome` hand a previewer to them
 * (`app/(auth)/_layout.tsx`), and so does the new Frapp's gate.
 */
export const JOIN_FLOW_PATH = "/x/join";
export const WELCOME_FLOW_PATH = "/x/welcome";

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
