/**
 * The recruitment bounty board's limits and words (#9507,
 * `spec/behavior/rush.md` § Bounties), shared by the API's checks and both
 * apps' forms. The database holds the same limits as check constraints
 * (`20270101220721_rush_bounties.sql`).
 */

export const RUSH_BOUNTY_TITLE_MAX = 80;
export const RUSH_BOUNTY_DETAILS_MAX = 500;
export const RUSH_BOUNTY_POINTS_MIN = 1;
export const RUSH_BOUNTY_POINTS_MAX = 10_000;
export const RUSH_BOUNTY_PER_MEMBER_MAX = 100;
export const RUSH_BOUNTY_SEATS_MAX = 500;
export const RUSH_BOUNTY_PROOF_MAX = 500;
export const RUSH_BOUNTY_SEND_BACK_REASON_MAX = 300;

/**
 * The `view` a recruitment notice names to open the bounty board: the API
 * sends it on a claim confirmed or sent back, and both apps' links to
 * Recruitment read it (`/rush?view=bounties` on web).
 */
export const RUSH_BOUNTIES_VIEW = "bounties";

/** Where a member's claim on a bounty stands. */
export type RushBountyClaimStatus =
  | "working"
  | "turned_in"
  | "sent_back"
  | "confirmed"
  | "given_back";

/** What each state is called on the board and in a member's list. */
export const RUSH_BOUNTY_STATUS_WORDS: Readonly<
  Record<RushBountyClaimStatus, string>
> = {
  working: "Working on",
  turned_in: "Waiting for a check",
  sent_back: "Sent back",
  confirmed: "Paid",
  given_back: "Given back",
};

/** The board's own words, written once for both apps. */
export const RUSH_BOUNTY_WORDS = {
  view: "Bounties",
  board: "Quest board",
  wanted: "Wanted",
  standings: "Top hunters",
  mine: "Your quests",
  toCheck: "To check",
  post: "Post a bounty",
  take: "Take it",
  turnIn: "Turn in",
  giveBack: "Give it back",
  confirm: "Confirm",
  sendBack: "Send back",
  end: "Take it down",
  endTitle: "Take this bounty down?",
  endLine: "Nobody can start it again.",
  empty: "No bounties posted yet.",
  emptyRun: "Post the first bounty.",
  nothingToCheck: "Nothing to check.",
  noQuests: "No quests yet.",
  noStandings: "Nobody has earned any yet.",
  bounty: "bounty",
  edit: "Edit",
  cantLoad: "Couldn't load the bounties.",
  loading: "Loading bounties",
  ended: "Ended",
  youDidIt: (times: number) => (times === 1 ? "Done once" : `Done ${times} times`),
} as const;

/** The post and edit form's words. */
export const RUSH_BOUNTY_FORM_WORDS = {
  postTitle: "Post a bounty",
  editTitle: "Edit bounty",
  post: "Post",
  save: "Save",
  title: "What to do",
  details: "What counts",
  points: "Points",
  perMember: "Times each member can do it",
  seats: "Places",
  everyTime: "No limit",
  needsProspect: "Name the prospect",
  endsOn: "Last day",
  missingTitle: "Say what to do first",
  badPoints: (min: number, max: number) => `Points go from ${min} to ${max.toLocaleString("en-US")}`,
  badCount: (max: number) => `Pick a number from 1 to ${max}`,
} as const;

/** The turn-in and send-back forms' words. */
export const RUSH_BOUNTY_PROOF_WORDS = {
  turnInTitle: "Turn in",
  proof: "What you did",
  prospect: "Prospect",
  pickProspect: "Pick a prospect",
  missingProof: "Say what you did first",
  missingProspect: "Pick the prospect first",
  sendBackTitle: "Send back",
  reason: "What's missing",
  missingReason: "Say what's missing first",
  sentBackBecause: (reason: string) => `Sent back: ${reason}`,
} as const;
