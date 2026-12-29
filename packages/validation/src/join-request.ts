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

export const JOIN_REQUEST_WORDS = {
  /** The Directory's section, over the council's members. */
  section: "Asked to join",
  loadFailed: "Couldn't load who asked to join",
  accept: "Accept",
  decline: "Decline",
  declineTitle: (name: string) => `Decline ${name}?`,
  joined: (name: string) => `${name} is in`,
  acceptFailed: "Couldn't accept that.",
  declineFailed: "Couldn't decline that.",
  /** The officers' notice and the starter's email. */
  asked: (name: string, council: string) => `${name} asked to join ${council}`,
  someone: "Someone at your school",
  open: "See who asked",
  /** The notice and the email to whoever asked, once they're let in. */
  accepted: (council: string) => `You're in ${council}`,
  acceptedLine: "Your request to join was accepted",
  openCouncil: "Open your council",
} as const;

/**
 * Where the starter's email goes: the Directory's members, which who asked is
 * over. `tab` is for the web and phone apps from before the list moved there
 * (#9332), which have it under Invited and don't read `asks`.
 */
export const JOIN_REQUESTS_EMAILED = "/members?tab=invited&asks=actives";

/**
 * The officers' notice of an ask, by its `data.target`. It opens the
 * Directory's members, which who asked is listed over, and only that list
 * reads it (#9332). `view` is what phone apps from before the list moved
 * there open, their Invited list, so it stays.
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
