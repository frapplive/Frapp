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

/** Whether `pathname` is one of joining's routes. */
export function isJoinFlowPath(pathname: string): boolean {
  return pathname === JOIN_FLOW_PATH || pathname === WELCOME_FLOW_PATH;
}
