import { joinNames } from "./ai-copy";
import type { GoalMetric } from "./chapter-goals";
import type { RushBidVoteNamesSeenBy } from "./rush-bid-vote";

/**
 * The words a module page of Chapter settings says (#6030), on web and the
 * phone alike, so the two can't drift. Each page's
 * layout lives in its app; what its rows, lines and footnotes say lives here.
 * The Who can and Goals footnotes sit beside the Chapter tab's in
 * `chapter-settings-copy.ts`.
 */

/** What an always-on module (Chat, Announcements) says where a switch would be. */
export const MODULE_ALWAYS_ON = "Always on";

/** A number typed into a rule, its unit after the field. */
export type NumberRuleCopy = {
  label: string;
  hint?: string;
  suffix: string;
};

/** Points → Rules: the two limits on points added or taken by hand. */
export const POINTS_RULES_COPY = {
  rate: {
    label: "Adjustments per officer each hour",
    suffix: "an hour",
  },
  flag: {
    label: "Flag adjustments of",
    hint: "Another officer checks these.",
    suffix: "points",
  },
} as const satisfies {
  rate: NumberRuleCopy;
  flag: NumberRuleCopy;
};

/** Service hours → Rules: the point rate and the proof switch. */
export const SERVICE_RULES_COPY = {
  rate: {
    label: "Minutes of service per point",
    suffix: "minutes",
  },
  proof: {
    label: "Ask for proof",
    hint: "A photo or a signed slip, which the approving officer sees.",
  },
} as const;

/** Each goal's words: its row, its field's line and unit, and its save. */
export const GOAL_METRIC_COPY: Readonly<
  Record<GoalMetric, NumberRuleCopy & { saved: string }>
> = {
  points: {
    label: "Points goal",
    suffix: "points",
    saved: "Points goal saved",
  },
  service: {
    label: "Service hours goal",
    suffix: "hours",
    saved: "Service hours goal saved",
  },
};

/** The words of a goal's own page (#1062, #6030). */
export const GOAL_PAGE_COPY = {
  hint: "Set a different goal for a role.",
  addRole: "Different goal for a role",
  findRole: "Find a role",
  removedRole: "Removed role",
} as const;

/** Meetings' row and its page. */
export const MEETING_SECTIONS_COPY = {
  title: "Sections in the minutes",
  footnote:
    "Every meeting's minutes show these, in this order. A section switched off keeps what earlier minutes wrote in it.",
  failed: "Couldn't change the sections",
} as const;

/** Announcements' one group: the channel officers post in. */
export const ANNOUNCEMENTS_CHANNEL_COPY = {
  heading: "Where they post",
  label: "Announcements channel",
  footnote: "Who can post is set on the channel.",
} as const;

/**
 * A bounded whole number as typed into a rule or a goal, or the sentence
 * saying why it isn't one, said under the field on save or leaving it, never
 * per keystroke (Paul, 2026-11-06). Both apps' number rows read it.
 */
export function readBoundedNumber(
  draft: string,
  min: number,
  max: number,
): { value: number } | { error: string } {
  const trimmed = draft.trim();
  if (trimmed === "") return { error: "Enter a number." };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < min) {
    return { error: `Use a whole number from ${min}.` };
  }
  if (value > max) {
    return { error: `Use ${max.toLocaleString("en-US")} or less.` };
  }
  return { value };
}

/**
 * Recruitment's module page (#5924, #5934, #6030, #7674), on web and the
 * phone: its rules for voting on bids, its follow-up days, its Joining and
 * Sign-ups picks, and its Stages and Tags pages. Every setting carries one
 * plain line under it saying what it does, for a rush chair seeing the page
 * for the first time (Winston, 2026-12-30, #9448).
 */
export const RUSH_SETTINGS_COPY = {
  roleCantChange: "Your role can't change this.",
  voting: {
    heading: "Voting on bids",
    /** Beside the heading, behind the i. */
    footnote:
      "Each name is voted on by these rules as they stand when it opens. A result doesn't give the bid: you mark that on the prospect.",
    who: "Who votes",
    whoHint: "Members with any of these roles vote on each name.",
    /** Read with a role in Who votes: "Actives, 47 people". */
    whoSpoken: (role: string, people: number) =>
      `${role}, ${people === 1 ? "1 person" : `${people} people`}`,
    /** Who votes once more roles are picked than its pill can name. */
    whoCount: (roles: number) => (roles === 1 ? "1 role" : `${roles} roles`),
    /** The one role left is held: a vote needs somebody. */
    whoLast: "One role has to vote",
    whoFull: (max: number) => `Up to ${max} roles`,
    quorum: "Quorum",
    /** Under Quorum: how many people it comes to. */
    quorumOf: (needed: number, voters: number) =>
      voters === 1
        ? "The one voter has to answer for a name to get a result."
        : `At least ${needed} of ${voters} voters have to answer for a name to get a result.`,
    /** Under Quorum while the voters aren't counted yet. */
    quorumHint: "How many voters have to answer for a name to get a result.",
    pass: "Yes votes to pass",
    /**
     * Under Yes votes to pass, as the database counts it
     * (`20261223155246_bid_votes.sql`): 67 is exactly two thirds, 50 is
     * more than half, so a tie fails.
     */
    passHint: (percent: number) =>
      `${
        percent === 50
          ? "More than half"
          : percent === 67
            ? "At least two thirds"
            : percent >= 100
              ? "All"
              : `At least ${percent}%`
      } of the yes and no votes on a name have to be yes.`,
    percent: "%",
    percentRange: (min: number, max: number) =>
      `Pick from ${min} to ${max} percent.`,
    abstain: "Members can abstain",
    abstainHint: "An abstain counts toward quorum, not for or against.",
    namesSeenBy: "Who can see who voted",
    namesSeenByHint: "Who sees each member's answer once a name is settled.",
    namesSeenByOptions: {
      nobody: "Nobody",
      runner: "Whoever runs the vote",
      everyone: "Every member",
    } satisfies Record<RushBidVoteNamesSeenBy, string>,
    failed: {
      who: "Couldn't change who votes",
      quorum: "Couldn't save the quorum",
      pass: "Couldn't save the yes votes to pass",
      abstain: "Couldn't change whether members can abstain",
      namesSeenBy: "Couldn't change who can see who voted",
    },
  },
  staleDays: {
    label: "Needs follow-up after",
    hint: "A prospect with no logged contact for this long is flagged, and their owner is told.",
    failed: "Couldn't save the follow-up days",
  },
  daysSuffix: "days",
  /** The unit beside a count of exactly 1. */
  daySuffix: "day",
  daysRange: (min: number, max: number) => `Pick from ${min} to ${max} days.`,
  joining: {
    heading: "Joining",
    label: "New member role",
    hint: "Filled in when you invite someone to Frapp from their prospect.",
    noRole: "Your New members tier has no role. Pick one.",
    defaultSuffix: " (default)",
    pick: "Pick a role",
    rolesFailed: "Couldn't load roles",
  },
  signUps: {
    heading: "Sign-ups",
    footnote:
      "Used once your sign-up form is open. The card shows each person's name, class and who referred them, never contact details.",
    contacts: "Recruitment contacts",
    contactsHint: "Members with this role are told about each new sign-up.",
    noContacts: "No role",
    pickContacts: "Pick a role",
    card: "Card channel",
    cardHint: "Each day's new sign-ups are posted here as one card.",
    noCard: "No card",
    pickChannel: "Pick a channel",
  },
  /**
   * Under the Sign-up form row. The three Tools lines stay short enough to
   * keep one line beside their value in a 375 px pane, so the row doesn't
   * grow when the value lands (`holds-still.spec.ts`).
   */
  formHint: "The page people sign up on.",
  stages: {
    title: "Stages",
    /** Under the Stages row. */
    hint: "The steps on your board.",
    newStage: "New stage",
    /** A stage dropped past its kind: "Met stages stay together". */
    among: (kind: string) => `${kind} stages stay together`,
    goesAfter: "Goes after",
    hidden: "Hidden",
    show: (label: string) => `Show ${label} on the board`,
    failed: "Couldn't save the stages",
    loading: "Loading the stages",
    loadFailed: "Couldn't load the stages.",
    refreshFailed: "Couldn't refresh the stages.",
  },
  tags: {
    title: "Tags",
    /** Under the Tags row. */
    hint: "Labels for prospects.",
    add: "Add a tag",
    full: (max: number) => `A chapter can have up to ${max} tags.`,
    deleteTitle: (label: string) => `Delete ${label}?`,
    deleteBody: "It comes off every prospect tagged with it.",
    deleteAction: "Delete tag",
    loading: "Loading the tags",
    loadFailed: "Couldn't load the tags.",
    refreshFailed: "Couldn't refresh the tags.",
  },
  stagesAndTagsFailed: "Couldn't load the stages and tags.",
} as const;

/** The contacts row's warning: who holding the role can't open recruitment. */
export function rushContactsSkippedLine(names: readonly string[]): string {
  return `${joinNames(names)} can't open recruitment, so ${
    names.length === 1 ? "isn't" : "aren't"
  } told.`;
}
