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
