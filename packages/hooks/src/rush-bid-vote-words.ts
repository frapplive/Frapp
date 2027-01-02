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

/** A step's question ends with it when the step can't be taken back. */
const CANT_UNDO = "This can't be undone.";

const closing = (what: string, short: string | null) =>
  [`Voting closes on ${what} now.`, short, CANT_UNDO].filter(Boolean).join(" ");

export const RUSH_BID_VOTE_WORDS = {
  title: "Bid vote",
  /** Everybody in the vote, beside the one shown. */
  everybody: "In this vote",
  /** A vote open for a while: who the viewer has yet to answer, and hasn't. */
  toAnswer: "Still to answer",
  answered: "Answered",
  /** Beside those two: settled already, or not the viewer's to answer. */
  rest: "The rest",
  /** Once the viewer has answered on everybody. */
  everyone: "That's everyone",
  canChange: (until: string) => `You can change an answer until ${until}.`,
  /** A name's place: "3 of 6". */
  place: (at: number, of: number) => `${at} of ${of}`,
  /** Names a member hasn't answered: "3 left". */
  left: (count: number) => `${count} left`,
  /** What a card's button says: to answer, or only to look. */
  vote: "Vote",
  look: "Open",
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

  metInPerson: (day: string) => `Met in person ${day}`,

  /** Beside the count: what it had to be. */
  toPass: (percent: number) => `${percent}% to pass`,
  /** Not only who took part: once a name closes, each person's answer shows. */
  seenBy: {
    nobody: { yours: "Your vote is anonymous.", all: "Votes are anonymous." },
    runner: {
      yours: "Whoever runs it will see your vote.",
      all: "Whoever runs it will see each vote.",
    },
    everyone: {
      yours: "Everyone will see your vote.",
      all: "Everyone will see each vote.",
    },
  } satisfies Record<RushBidVoteNamesSeenBy, { yours: string; all: string }>,

  /** Beside how many have voted: how many must. */
  needed: (needed: number) => `${needed} needed`,
  haveVoted: (voted: number, of: number) =>
    voted === 1 ? `1 of ${of} has voted` : `${voted} of ${of} have voted`,
  voted: (voted: number, of: number) => `${voted} of ${of} voted`,
  tooFewOf: (voted: number, needed: number) =>
    `Too few voted, ${voted} of the ${needed} needed`,

  passed: "Passed",
  notPassed: "Not passed",
  tooFew: "Too few voted",
  notOpenYet: "Not open yet",
  skipped: "Skipped",
  noResult: "No result",

  /** "39 yes, 4 no, 1 abstained". A line breaks after a comma, never inside one. */
  count: (yes: number, no: number, abstained = 0) =>
    [
      `${yes}\u00a0yes`,
      `${no}\u00a0no`,
      ...(abstained > 0 ? [`${abstained}\u00a0abstained`] : []),
    ].join(", "),
  hushed: "Only whoever runs votes sees the count.",
  showCount: "Show the count",
  hideCount: "Hide the count",
  whoVoted: "Who voted",
  showWhoVoted: "Show who voted",
  openVote: "Open vote",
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
  next: "Next person",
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
  closeOne: (name: string, short: boolean) =>
    closing(name, short ? "It's short of quorum." : null),
  /** `short` is how many of them are under quorum. */
  closeMany: (names: number, short: number) =>
    closing(
      `${names} names`,
      short === 0
        ? null
        : short === names
          ? "All of them are short of quorum."
          : `${short} of them ${short === 1 ? "is" : "are"} short of quorum.`,
    ),
  skipTitle: (name: string) => `Skip ${name}?`,
  skipBody: (votes: number) =>
    `${votes === 1 ? "1 vote is" : `${votes} votes are`} removed. ${CANT_UNDO}`,
  againTitle: (name: string) => `Vote again on ${name}?`,
  againBody: "This removes the result. It can't be undone.",
  endTitle: "End the vote?",
  endOne: (name: string) => `${name} ends without a result. ${CANT_UNDO}`,
  endMany: (names: number) =>
    `${names} names end without a result. ${CANT_UNDO}`,

  failed: {
    load: "Couldn't load the vote",
    about: "Couldn't load what is known of them",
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
} as const;

/** "tomorrow at 8:00 PM": when a vote closes, in a sentence. */
export function bidVoteTimeWords(at: Date, now: Date): string {
  return `${dayInLine(at, now)} at ${formatScheduleTime(at)}`;
}

/** "Closes tomorrow at 8:00 PM", as the notice says it. */
export function bidVoteClosesWords(at: Date, now: Date): string {
  return `Closes ${bidVoteTimeWords(at, now)}`;
}
