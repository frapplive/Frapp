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
  empty: "No bounties posted yet.",
} as const;
