import type {
  RushBidVoteAnswer,
  RushBidVoteNamesSeenBy,
} from "@repo/validation";
import { formatScheduleTime } from "./scheduled-message-times";
import { dayInLine } from "./up-next";

/**
 * What the chapter's vote on bids says (#7674, `spec/behavior/rush.md`
 * § Voting on bids), on web and the phone alike. Apart from the model
 * (`rush-bid-vote.ts`), because the shell's Needs you reads these too.
 */

/**
 * The one name every answer control records when it is pressed, on both apps:
 * a member's answer is secret, so Yes, No and Abstain must be told apart by
 * nothing that leaves the device but the ballot itself.
 */
export const RUSH_BID_VOTE_ANSWER_TRACK = "Bid vote answer";

const members = (count: number) =>
  count === 1 ? "1 member" : `${count} members`;

export const RUSH_BID_VOTE_WORDS = {
  title: "Bid vote",
  /** Over the names beside the stage. */
  bidReady: "Bid ready",
  /** A name's place: "3 of 6". */
  place: (at: number, of: number) => `${at} of ${of}`,
  /** Names a member hasn't answered: "3 left". */
  left: (count: number) => `${count} left`,
  votingNow: "Voting now",
  voting: "Voting",
  votingClosed: "Voting closed",
  noNames: "No names to vote on",
  unavailable: "This vote isn't available",

  answers: {
    yes: "Yes",
    no: "No",
    abstain: "Abstain",
  } satisfies Record<RushBidVoteAnswer, string>,
  /** The three answers as a group, for a screen reader. */
  yourVoteOn: (name: string) => `Your vote on ${name}`,

  classOf: (year: number) => `Class of ${year}`,
  prospectOf: (owner: string) => `${owner}'s prospect`,
  yourProspect: "Your prospect",
  ratingFrom: (count: number) => `from ${count}`,

  toPass: (percent: number) => `${percent}% to pass`,
  seenBy: {
    nobody: "Anonymous",
    runner: "Whoever runs it sees who voted",
    everyone: "Everyone sees who voted",
  } satisfies Record<RushBidVoteNamesSeenBy, string>,

  quorum: (needed: number) => `Quorum ${needed}`,
  haveVoted: (voted: number, of: number) =>
    voted === 1 ? `1 of ${of} has voted` : `${voted} of ${of} have voted`,
  voted: (voted: number, of: number) => `${voted} of ${of} voted`,

  passed: "Passed",
  notPassed: "Not passed",
  tooFew: "Too few voted",
  skipped: "Skipped",
  noResult: "No result",

  /** "39 yes, 4 no, 1 abstained". */
  count: (yes: number, no: number, abstained = 0) =>
    [
      `${yes} yes`,
      `${no} no`,
      ...(abstained > 0 ? [`${abstained} abstained`] : []),
    ].join(", "),
  showCount: "Show the count",
  hideCount: "Hide the count",
  whoVoted: "Who voted",
  showWhoVoted: "Show who voted",
  hideWhoVoted: "Hide who voted",
  /** The names' three tabs, with how many are under each. */
  tabs: { yes: "Yes", no: "No", abstain: "Abstained" } satisfies Record<
    RushBidVoteAnswer,
    string
  >,
  nobody: "Nobody",
  namesFailed: "Couldn't load who voted",

  start: "Start a vote",
  close: "Close voting",
  skip: "Skip",
  open: "Open voting",
  next: (name: string) => `Next, ${name}`,
  again: "Vote again",
  end: "End the vote",
  extend: "Keep open another day",
  endWithout: "End without a result",

  /** Why a control is greyed, as its hover word: four words at most. */
  offline: "You're offline",
  quorumIs: (needed: number) => `Quorum is ${members(needed)}`,
  otherOpen: "Another name is open",
  nobodyReady: "Nobody is Bid ready",

  closeTitle: "Close voting?",
  closeOne: (name: string) =>
    `Voting closes on ${name} now. This can't be undone.`,
  closeMany: (names: number) =>
    `Voting closes on ${names} names now. This can't be undone.`,
  endTitle: "End the vote?",
  endOne: (name: string) =>
    `${name} ends without a result. This can't be undone.`,
  endMany: (names: number) =>
    `${names} names end without a result. This can't be undone.`,

  failed: {
    load: "Couldn't load the vote",
    answer: "Couldn't save your vote",
    start: "Couldn't start the vote",
    results: "Couldn't save the result",
    open: "Couldn't open voting",
    close: "Couldn't close voting",
    skip: "Couldn't skip this name",
    extend: "Couldn't keep the vote open",
    end: "Couldn't end the vote",
  },
} as const;

/** Start a vote's popover, and Enter a result. */
export const RUSH_BID_VOTE_START_WORDS = {
  title: "Start a vote",
  room: "In the room",
  until: "Open until",
  date: "Date",
  time: "Time",
  enterResult: "Enter a result",
  start: "Start",
  save: "Save",
  pickResult: "Pick a result",
  tooMany: (max: number) => `Over ${max} picked`,
  /** One prospect's Passed and Not passed, for a screen reader. */
  resultOf: (name: string) => `Result for ${name}`,
  /** What is wrong with a closing time, under its field. */
  timeProblem: {
    needed: "Pick a date and time.",
    soon: (minutes: number) => `Pick a time at least ${minutes} minutes away.`,
    far: (days: number) => `Pick a time within ${days} days.`,
  },
  /** The same, as the held Start's hover word. */
  timeWord: {
    needed: "Date and time needed",
    soon: (minutes: number) => `Under ${minutes} minutes away`,
    far: (days: number) => `Over ${days} days away`,
  },
} as const;

/** "Until 8:00 PM", "Until 8:00 PM tomorrow", "Until 8:00 PM January 3". */
export function bidVoteUntilWords(at: Date, now: Date): string {
  const day = dayInLine(at, now);
  const time = `Until ${formatScheduleTime(at)}`;
  return day === "today" ? time : `${time} ${day}`;
}

/** "Closes tomorrow at 8:00 PM", as the notice says it. */
export function bidVoteClosesWords(at: Date, now: Date): string {
  return `Closes ${dayInLine(at, now)} at ${formatScheduleTime(at)}`;
}
