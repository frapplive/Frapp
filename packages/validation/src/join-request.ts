/**
 * Asking to join a council that's already on Frapp (#8757;
 * `spec/architecture/school-layer.md` § 5.3 "Asking to join"): its codes and
 * the words its officers read, shared by the API, the web and the phone.
 */

/** Where someone at the school stands with one of its councils. */
export const COUNCIL_STANDINGS = ["member", "asked", "none"] as const;
export type CouncilStanding = (typeof COUNCIL_STANDINGS)[number];

/** No such council at a school the caller is verified at. */
export const JOIN_REQUEST_COUNCIL_NOT_FOUND_CODE =
  "join_request.council_not_found";
/** Another officer answered it, or the person joined or left meanwhile. */
export const JOIN_REQUEST_GONE_CODE = "join_request.gone";
/** The invite was made but its email didn't send, so the ask stands. */
export const JOIN_REQUEST_INVITE_NOT_SENT_CODE = "join_request.invite_not_sent";

export const JOIN_REQUEST_WORDS = {
  /** The Invited list's section, over who was invited. */
  section: "Asked to join",
  loadFailed: "Couldn't load who asked to join",
  invite: "Invite",
  dismiss: "Dismiss",
  actions: (name: string) => `Actions for ${name}`,
  invited: (name: string) => `Invite sent to ${name}`,
  inviteFailed: "Couldn't send the invite.",
  dismissFailed: "Couldn't dismiss that.",
  /** The officers' notice and the starter's email. */
  asked: (name: string, council: string) => `${name} asked to join ${council}`,
  someone: "Someone at your school",
  open: "See who asked",
} as const;

/**
 * Where the officers' notice of an ask points (its `data.target`): the
 * Directory's Invited list. Only that list reads it. The Directory opens on
 * its members, so a visit there would clear the dot over an ask nobody saw
 * (#9332).
 */
export const JOIN_REQUEST_NOTICE = {
  screen: "members",
  view: "invited",
} as const;

/** Whether a notice's `data.target` is an ask to join a council. */
export function isJoinRequestNotice(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const { screen, view } = target as Record<string, unknown>;
  return (
    screen === JOIN_REQUEST_NOTICE.screen && view === JOIN_REQUEST_NOTICE.view
  );
}
