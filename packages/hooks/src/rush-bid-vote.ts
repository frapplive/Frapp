import type { components } from "@repo/api-sdk";
import { parseInstant } from "@repo/formatting";
import {
  RUSH_BID_VOTE_ANSWERS,
  faceInitials,
  type RushBidVoteAnswer,
} from "@repo/validation";
import {
  RUSH_BID_VOTE_WORDS as WORDS,
  bidVoteClosesWords,
  bidVoteTimeWords,
} from "./rush-bid-vote-words";
import { rushCardBy, rushWhose } from "./rush-people";
import { rushRatingSummary } from "./rush-pipeline";

/**
 * The vote page's rules (#7674, `spec/behavior/rush.md` § Voting on bids):
 * what a vote draws for one viewer, worked out here once for web and the
 * phone. Pure, so every state is a test; the reads and writes are
 * `use-rush-bid-vote.ts`'s, and the words `rush-bid-vote-words.ts`'s.
 *
 * What a viewer may see is the API's to decide, and nothing here works it out
 * from permissions: `viewer_runs`, `viewer_can_answer`, `viewer_sees_names`
 * and whether a count was sent are read as they come. One rule is held here
 * too: a name that isn't settled never gives up a count, whatever was sent.
 */

export type RushBidVote = components["schemas"]["RushBidVoteDto"];
export type RushBidVoteName = components["schemas"]["RushBidVoteNameDto"];
export type RushBidVoteAnswerNames =
  components["schemas"]["RushBidVoteAnswersDto"];

/** Where a name stands on this device's clock. */
type RushBidVotePhase =
  | "waiting"
  | "voting"
  /** Past its closing time, its result not read yet. */
  | "counting"
  /** Closed short of quorum in a day vote. */
  | "short"
  | "passed"
  | "notPassed"
  | "skipped"
  /** Ended without a result. */
  | "none";

/** What a runner's control does (`useRushBidVoteRunner().run`). */
export type RushBidVoteStep =
  | { do: "open" | "close" | "skip"; nameId: string }
  | { do: "closeDay" | "extend" | "end"; voteId: string };

export interface RushBidVoteAction {
  key: "close" | "skip" | "open" | "next" | "again" | "extend" | "end";
  label: string;
  step: RushBidVoteStep;
  disabled: boolean;
  /** Why it is greyed; `null` when it isn't, or while a press is out. */
  why: string | null;
  /** Asked first, because the step can't be undone. */
  confirm: RushBidVoteQuestion | null;
}

export interface RushBidVoteQuestion {
  title: string;
  body: string;
  action: string;
}

/** One answer to press. Record every one as `RUSH_BID_VOTE_ANSWER_TRACK`. */
interface RushBidVotePill {
  answer: RushBidVoteAnswer;
  label: string;
  picked: boolean;
}

/** How many have voted, against how many must (`Ballot`'s `turnout`). */
interface RushBidVoteTurnout {
  /** "31 of 47 have voted"; "19 of 47 voted" once closed. */
  line: string;
  /** "24 needed". */
  needed: string;
  /** How much of the bar is filled, and where its mark is: 0 to 1. */
  fill: number;
  mark: number;
  /** Voting closed under the mark. */
  short: boolean;
}

export interface RushBidVoteNameView {
  /** This name in this round: new once it is voted on again. */
  key: string;
  nameId: string;
  round: number;
  candidateId: string;
  /** Its place in the vote, from 1. */
  number: number;
  name: string;
  initials: string;
  /** "Devin's prospect · Class of 2029". */
  by: string | null;
  /** "4.5" and "from 14 ratings", to whoever was sent them; never on a wall. */
  rating: { average: string; from: string } | null;
  phase: RushBidVotePhase;
  /** Where it stands, unless it is open: "Passed", "Not open yet". */
  outcome: {
    word: string;
    went: "passed" | "failed" | "short" | null;
  } | null;
  /**
   * Its line among everybody: "Voting", "Skipped", the viewer's own answer, or
   * what came of it, with a mark. `spoken` is all of the line.
   */
  standing: {
    mark: "passed" | "notPassed" | null;
    word: string | null;
    spoken: string;
  };
  /** The viewer's three answers (two when nobody may abstain). */
  pills: RushBidVotePill[] | null;
  /** The one they gave, in words. */
  answer: string | null;
  /**
   * What its card in a list says under the name: "31 of 47 voted" while voting
   * is open, to whoever runs it or has no answer to give, and the rating to a
   * voter; then what came of it, "Too few voted, 19 of the 24 needed".
   */
  line: string | null;
  turnout: RushBidVoteTurnout | null;
  /** How the answers split, to whoever may see it. */
  split: {
    yes: number;
    no: number;
    abstain: number;
    line: string;
    /** "67% to pass". */
    toPass: string | null;
  } | null;
  /** The viewer may read who gave each answer (`useRushBidVoteNames`). */
  opensNames: boolean;
  /**
   * Its count and names are for whoever runs votes alone. On a page others may
   * be looking at, draw them only once they are asked for.
   */
  hushed: boolean;
}

/** Everybody in the vote but the one shown, beside them on web. */
export interface RushBidVoteGroup {
  title: string;
  names: RushBidVoteNameView[];
}

export interface RushBidVoteView {
  voteId: string;
  mode: RushBidVote["mode"];
  running: boolean;
  /** A runner's own page, up where the whole room reads it. */
  onWall: boolean;
  /**
   * One name at a time: a vote in the room, one name alone, and a vote open
   * for a while until the viewer has answered on everybody. Else every name in
   * a list.
   */
  layout: "stage" | "list";
  names: RushBidVoteNameView[];
  /** The name on the stage; `null` in a list. */
  stage: RushBidVoteNameView | null;
  /** The one to answer after it, so their page can be read ahead. */
  upNext: RushBidVoteNameView | null;
  /** Which of several is on the stage. */
  steps: { at: number; of: number } | null;
  /** The others, where a wide page lists them beside the stage. */
  groups: RushBidVoteGroup[];
  /** The stage's name: "Bid vote, 1 of 3". */
  title: string;
  /** Web's: "Bid vote · 3 left", what waits on the viewer. */
  titleLine: string;
  /** The vote's rules, and what the stage doesn't draw of how it stands. */
  rules: string | null;
  /** Over a list. */
  heading: { title: string; line: string | null };
  /** The runner's one action in the header. */
  headerAction: RushBidVoteAction | null;
  /** The runner's actions on the name shown, or a list's; the main one first. */
  actions: RushBidVoteAction[];
}

/** A name somebody chose to look at, until the vote moves on. */
export interface RushBidVotePick {
  nameId: string;
  during: string;
}

export interface RushBidVoteViewOptions {
  now: Date;
  viewerId: string | null;
  pick?: RushBidVotePick | null;
  /** `bidVoteOpenMoment`, as the page last saw a name open. */
  opened?: string | null;
  offline?: boolean;
  /** A runner's step is out, so their controls wait. */
  busy?: boolean;
  /**
   * The page may be up on a wall: web at its desktop width. A runner's own
   * answers stay off it while a vote runs in the room.
   */
  bigScreen?: boolean;
}

type SettledCounts = Pick<
  RushBidVoteName,
  "result" | "yes_count" | "no_count" | "abstain_count"
>;

/** The three counts of a settled name, or `null` when they weren't sent. */
export function bidVoteCounts(
  name: SettledCounts,
): { yes: number; no: number; abstain: number } | null {
  const { result, yes_count: yes, no_count: no } = name;
  if (result === null || yes === undefined || no === undefined) return null;
  return { yes, no, abstain: name.abstain_count ?? 0 };
}

function phaseOf(name: RushBidVoteName, timeUp: boolean): RushBidVotePhase {
  switch (name.status) {
    case "open":
      return timeUp ? "counting" : "voting";
    case "too_few":
      return "short";
    case "closed":
      return name.result === "passed" ? "passed" : "notPassed";
    case "ended":
      return "none";
    case "waiting":
    case "skipped":
      return name.status;
  }
}

/** What each phase says of a name nobody can answer. */
const OUTCOMES: Record<RushBidVotePhase, RushBidVoteNameView["outcome"]> = {
  waiting: { word: WORDS.notOpenYet, went: null },
  voting: null,
  counting: { word: WORDS.votingClosed, went: null },
  short: { word: WORDS.tooFew, went: "short" },
  passed: { word: WORDS.passed, went: "passed" },
  notPassed: { word: WORDS.notPassed, went: "failed" },
  skipped: { word: WORDS.skipped, went: null },
  none: { word: WORDS.noResult, went: null },
};

/** The answers in the order they are drawn: Yes is under a right thumb. */
const DRAWN: readonly RushBidVoteAnswer[] = ["no", "abstain", "yes"];

/** Names left without a result if the vote ends now. */
const UNSETTLED: ReadonlySet<RushBidVoteName["status"]> = new Set([
  "waiting",
  "open",
  "too_few",
  "skipped",
]);

const isOpen = (name: RushBidVoteName) => name.status === "open";
const shortOfQuorum = (name: RushBidVoteName) =>
  name.voted < (name.quorum_needed ?? 1);

/** One name in one round, as a string. */
function bidVoteNameKey(name: Pick<RushBidVoteName, "id" | "round">): string {
  return `${name.id}:${name.round}`;
}

/** The name settled last. */
function lastClosed(names: readonly RushBidVoteName[]): RushBidVoteName | null {
  return names.reduce<RushBidVoteName | null>((last, name) => {
    if (name.status !== "closed" || !name.closed_at) return last;
    return last?.closed_at &&
      Date.parse(last.closed_at) > Date.parse(name.closed_at)
      ? last
      : name;
  }, null);
}

/** An open name and the result before it, as a string. */
function momentAt(
  open: RushBidVoteName | undefined,
  closed: RushBidVoteName | null,
): string {
  return [open, closed]
    .map((name) => (name ? bidVoteNameKey(name) : ""))
    .join("/");
}

/** What the room is on: the open name, and the last result. Moves with either. */
function momentOf(vote: RushBidVote): string {
  return momentAt(vote.names.find(isOpen), lastClosed(vote.names));
}

/**
 * The room's moment while a name is open, else `null`. A page keeps the last
 * one it saw and hands it back as `RushBidVoteViewOptions.opened`: a name that
 * ends without a result has no closing time to know it by.
 */
export function bidVoteOpenMoment(vote: RushBidVote): string | null {
  return vote.names.some(isOpen) ? momentOf(vote) : null;
}

/**
 * The name voting was last open on: one skipped or ended without a result as
 * the page looked on, else the one settled last.
 */
function lastOpen(
  { names }: RushBidVote,
  opened: string | null | undefined,
): RushBidVoteName | null {
  const closed = lastClosed(names);
  return names.find((name) => momentAt(name, closed) === opened) ?? closed;
}

/**
 * Where the vote stands. It never comes back to what it was: a name opened
 * again is in its next round.
 */
function stateOf(vote: RushBidVote): string {
  return vote.names
    .map((name) => `${bidVoteNameKey(name)}:${name.status}`)
    .join("/");
}

/** Chooses a name to look at, for `rushBidVoteView`'s `pick`. */
export function pickBidVoteName(
  vote: RushBidVote,
  nameId: string,
): RushBidVotePick {
  return { nameId, during: stateOf(vote) };
}

/** The one chosen to look at, while the vote stands where it did. */
const chosenName = (
  vote: RushBidVote,
  pick: RushBidVotePick | null | undefined,
): RushBidVoteName | null =>
  (pick &&
    pick.during === stateOf(vote) &&
    vote.names.find((name) => name.id === pick.nameId)) ||
  null;

/**
 * The name on the stage in the room, or of a vote on one name: the one chosen;
 * else the open one; else the last to be open, which stays up until the next
 * name opens; else the first name still to come.
 */
function shownName(
  vote: RushBidVote,
  { pick, opened }: RushBidVoteViewOptions,
): RushBidVoteName | null {
  const { names } = vote;
  return (
    chosenName(vote, pick) ??
    names.find(isOpen) ??
    lastOpen(vote, opened) ??
    names.find((name) => name.status === "waiting") ??
    names[0] ??
    null
  );
}

/**
 * The name a vote in the room goes to after this one: the first still waiting
 * after it, else the first waiting at all. The order `skip` follows in the
 * database (`skip_rush_bid_vote_name`), so Next and Skip agree.
 */
export function nextBidVoteName(
  names: readonly RushBidVoteName[],
  afterId: string,
): RushBidVoteName | null {
  const at = names.findIndex((name) => name.id === afterId);
  const isWaiting = (name: RushBidVoteName) => name.status === "waiting";
  return names.slice(at + 1).find(isWaiting) ?? names.find(isWaiting) ?? null;
}

/** Names in the vote that wait on the viewer's answer. */
export function bidVoteLeft(vote: RushBidVote, now: Date): number {
  if (vote.status !== "open" || timeIsUp(vote, now)) return 0;
  return vote.names.filter(
    (name) =>
      isOpen(name) && name.viewer_can_answer && name.viewer_answer === null,
  ).length;
}

/** A day vote past its closing time. The database closes it on the next read. */
function timeIsUp(vote: RushBidVote, now: Date): boolean {
  const closes = parseInstant(vote.closes_at);
  return closes !== null && closes.getTime() <= now.getTime();
}

/**
 * A room vote on its runner's wide page: a room is reading it, and still is
 * once the vote has ended.
 */
const isOnWall = (
  vote: RushBidVote,
  { bigScreen = false }: RushBidVoteViewOptions,
): boolean => bigScreen && vote.mode === "room" && vote.viewer_runs;

/** Nothing for somebody nobody has rated: the card has better to say. */
function ratingOf(name: RushBidVoteName): RushBidVoteNameView["rating"] {
  const rating = rushRatingSummary(name);
  return rating?.average
    ? { average: rating.average, from: rating.from }
    : null;
}

const share = (part: number, whole: number) =>
  whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;

/**
 * How many have voted against how many must: to a whole room, to whoever only
 * runs the vote, and to everybody once too few did.
 */
function turnoutOf(
  { eligible, quorum_needed: needed, voted }: RushBidVoteName,
  phase: RushBidVotePhase,
): RushBidVoteTurnout | null {
  if (phase !== "voting" && phase !== "short") return null;
  if (eligible === null || needed === null) return null;
  return {
    line:
      phase === "voting"
        ? WORDS.haveVoted(voted, eligible)
        : WORDS.voted(voted, eligible),
    needed: WORDS.needed(needed),
    fill: share(voted, eligible),
    mark: share(needed, eligible),
    short: phase === "short",
  };
}

/** Its line among everybody: one still to come says nothing. */
function standingOf(
  name: string,
  phase: RushBidVotePhase,
  answer: string | null,
  mode: RushBidVote["mode"],
): RushBidVoteNameView["standing"] {
  const outcome = OUTCOMES[phase]?.word ?? null;
  if (phase === "passed" || phase === "notPassed") {
    return { mark: phase, word: outcome, spoken: `${name}, ${outcome}` };
  }
  // One name is open at a time in the room; open for a while, they all are.
  const word =
    phase === "voting"
      ? mode === "room"
        ? WORDS.voting
        : answer
      : phase === "skipped" || phase === "none"
        ? outcome
        : null;
  const spoken = [name, word ?? outcome].filter(Boolean).join(", ");
  return { mark: null, word, spoken };
}

function nameView(
  name: RushBidVoteName,
  at: number,
  vote: RushBidVote,
  options: RushBidVoteViewOptions,
): RushBidVoteNameView {
  const { now, viewerId } = options;
  const phase = phaseOf(name, timeIsUp(vote, now));
  const settled = phase === "passed" || phase === "notPassed";
  const outcome = OUTCOMES[phase];
  const counts = settled ? bidVoteCounts(name) : null;
  const answers =
    phase === "voting" && name.viewer_can_answer && !isOnWall(vote, options);
  const answer =
    answers && name.viewer_answer ? WORDS.answers[name.viewer_answer] : null;
  // The room may not read it, as it may not read what members say.
  const rating = isOnWall(vote, options) ? null : ratingOf(name);
  const { eligible, voted, quorum_needed: needed } = name;
  return {
    key: bidVoteNameKey(name),
    nameId: name.id,
    round: name.round,
    candidateId: name.candidate_id,
    number: at + 1,
    name: name.display_name,
    initials: faceInitials(name.display_name),
    by: rushCardBy(rushWhose(name, viewerId), name.class_year),
    rating,
    phase,
    outcome,
    standing: standingOf(name.display_name, phase, answer, vote.mode),
    pills: answers
      ? DRAWN.filter(
          (each) => each !== "abstain" || name.can_abstain === true,
        ).map((each) => ({
          answer: each,
          label: WORDS.answers[each],
          picked: name.viewer_answer === each,
        }))
      : null,
    answer,
    line:
      phase === "voting"
        ? answers && !vote.viewer_runs
          ? rating && `${rating.average} ${rating.from}`
          : eligible === null
            ? null
            : WORDS.voted(voted, eligible)
        : phase === "short" && needed !== null
          ? WORDS.tooFewOf(voted, needed)
          : (outcome?.word ?? null),
    turnout: vote.mode === "room" || !answers ? turnoutOf(name, phase) : null,
    split: counts && {
      ...counts,
      line: WORDS.count(counts.yes, counts.no, counts.abstain),
      toPass:
        name.pass_percent === null ? null : WORDS.toPass(name.pass_percent),
    },
    opensNames: settled && name.viewer_sees_names,
    hushed: name.names_seen_by !== "everyone",
  };
}

/** The value every name with its rules agrees on, else `null`. */
function agreed<T>(
  names: readonly RushBidVoteName[],
  read: (name: RushBidVoteName) => T | null,
): T | null {
  const values = new Set(
    names.map(read).filter((value): value is T => value !== null),
  );
  return values.size === 1 ? [...values][0]! : null;
}

/**
 * What an answer is given under: until when, and who sees who voted, on one
 * name or as every name agrees on them.
 */
function rulesOf(
  vote: RushBidVote,
  names: readonly RushBidVoteName[],
  yours: boolean,
  now: Date,
): (string | null)[] {
  const seenBy = agreed(names, (name) => name.names_seen_by);
  const closes = parseInstant(vote.closes_at);
  return [
    closes && `${timeKept(bidVoteClosesWords(closes, now))}.`,
    seenBy && WORDS.seenBy[seenBy][yours ? "yours" : "all"],
  ];
}

/** A line breaks before "at 8:00 PM", never inside it. */
const timeKept = (words: string) =>
  words.replace(/ at (\S+) (\S+)$/, " at\u00a0$1\u00a0$2");

const sentences = (each: (string | null)[]) =>
  each.filter(Boolean).join(" ") || null;

/** Under the stage's name: the rules while it is open, then who sees the count. */
function stageRules(
  vote: RushBidVote,
  raw: RushBidVoteName,
  { phase, pills, turnout, split, hushed }: RushBidVoteNameView,
  now: Date,
): string | null {
  if (phase === "voting") {
    return sentences([
      turnout || raw.eligible === null
        ? null
        : `${WORDS.haveVoted(raw.voted, raw.eligible)}.`,
      ...rulesOf(vote, [raw], pills !== null, now),
    ]);
  }
  return split && hushed ? WORDS.hushed : null;
}

/** Over a list of everybody. */
function headingOf(
  vote: RushBidVote,
  names: readonly RushBidVoteNameView[],
  now: Date,
): RushBidVoteView["heading"] {
  const open = names.some((name) => name.phase === "voting");
  const closes = parseInstant(vote.closes_at);
  if (open && closes && names.some((name) => name.pills)) {
    return {
      title: WORDS.everyone,
      line: WORDS.canChange(bidVoteTimeWords(closes, now)),
    };
  }
  return {
    title: WORDS.title,
    line: open
      ? sentences(rulesOf(vote, vote.names, false, now))
      : names.some((name) => name.split && name.hushed)
        ? WORDS.hushed
        : null,
  };
}

/** The runner's controls: greyed together while a step is out or offline. */
function runnerActions(
  vote: RushBidVote,
  shown: RushBidVoteName | null,
  { now, offline = false, busy = false }: RushBidVoteViewOptions,
): Pick<RushBidVoteView, "headerAction" | "actions"> {
  if (!vote.viewer_runs || vote.status !== "open") {
    return { headerAction: null, actions: [] };
  }
  const action = (
    key: RushBidVoteAction["key"],
    label: string,
    step: RushBidVoteStep,
    {
      why = null,
      confirm = null,
    }: Partial<Pick<RushBidVoteAction, "why" | "confirm">> = {},
  ): RushBidVoteAction => ({
    key,
    label,
    step,
    disabled: busy || offline || why !== null,
    why: offline ? WORDS.offline : why,
    confirm,
  });

  const [ending, ...others] = vote.names.filter((name) =>
    UNSETTLED.has(name.status),
  );
  const end = (label: string) =>
    action(
      "end",
      label,
      { do: "end", voteId: vote.id },
      {
        confirm: ending
          ? {
              title: WORDS.endTitle,
              body:
                others.length === 0
                  ? WORDS.endOne(ending.display_name)
                  : WORDS.endMany(others.length + 1),
              action: label,
            }
          : null,
      },
    );

  const open = vote.names.filter(isOpen);
  if (vote.mode !== "room") {
    if (open.length > 0) {
      // Past its time it closes itself, on the read already on its way.
      if (timeIsUp(vote, now)) return { headerAction: null, actions: [] };
      const short = open.filter(shortOfQuorum).length;
      return {
        headerAction: action(
          "close",
          WORDS.close,
          { do: "closeDay", voteId: vote.id },
          {
            confirm: {
              title: WORDS.closeTitle,
              body:
                open.length === 1
                  ? WORDS.closeOne(open[0]!.display_name, short > 0)
                  : WORDS.closeMany(open.length, short),
              action: WORDS.close,
            },
          },
        ),
        actions: [],
      };
    }
    return vote.names.some((name) => name.status === "too_few")
      ? {
          headerAction: null,
          actions: [
            action("extend", WORDS.extend, { do: "extend", voteId: vote.id }),
            end(WORDS.endWithout),
          ],
        }
      : { headerAction: end(WORDS.end), actions: [] };
  }

  const headerAction = end(WORDS.end);
  if (!shown) return { headerAction, actions: [] };
  const live = open[0] ?? null;
  const { id: nameId, display_name: name, status, voted } = shown;
  if (live?.id === nameId) {
    return {
      headerAction,
      actions: [
        action(
          "close",
          WORDS.close,
          { do: "close", nameId },
          {
            why: shortOfQuorum(shown)
              ? WORDS.quorumIs(shown.quorum_needed ?? 1)
              : null,
          },
        ),
        action(
          "skip",
          WORDS.skip,
          { do: "skip", nameId },
          {
            confirm:
              voted > 0
                ? {
                    title: WORDS.skipTitle(name),
                    body: WORDS.skipBody(voted),
                    action: WORDS.skip,
                  }
                : null,
          },
        ),
      ],
    };
  }

  // Looking back at a name while another is open holds its own action.
  const why = live ? WORDS.otherOpen : null;
  const openStep = { do: "open", nameId } as const;
  const own =
    status === "closed"
      ? [
          action("again", WORDS.again, openStep, {
            why,
            confirm: {
              title: WORDS.againTitle(name),
              body: WORDS.againBody,
              action: WORDS.again,
            },
          }),
        ]
      : status === "ended"
        ? []
        : [action("open", WORDS.open, openStep, { why })];
  const next = nextBidVoteName(vote.names, nameId);
  const opens = own[0]?.key === "open";
  if (live || (opens && next)) return { headerAction, actions: own };
  const on = next
    ? action("next", WORDS.next, {
        do: "open",
        nameId: next.id,
      })
    : headerAction;
  return {
    headerAction: next ? headerAction : null,
    actions: opens ? [...own, on] : [on, ...own],
  };
}

/** Everything a vote's page draws, for one viewer at one moment. */
export function rushBidVoteView(
  vote: RushBidVote,
  options: RushBidVoteViewOptions,
): RushBidVoteView {
  const { now, pick } = options;
  const running = vote.status === "open";
  const inRoom = running && vote.mode === "room";
  const names = vote.names.map((name, at) => nameView(name, at, vote, options));
  const several = names.length > 1;
  // Open for a while, whoever has answers to give is taken through everybody.
  const toAnswer = names.filter((name) => name.pills && name.answer === null);
  const oneByOne = !inRoom && several;
  const raw = oneByOne
    ? names.some((name) => name.pills)
      ? (chosenName(vote, pick) ??
        vote.names.find((name) => name.id === toAnswer[0]?.nameId) ??
        null)
      : null
    : shownName(vote, options);
  const stage = names.find((name) => name.nameId === raw?.id) ?? null;
  const others = names.filter((name) => name !== stage);
  const steps =
    stage && several && running ? { at: stage.number, of: names.length } : null;
  const left = oneByOne && toAnswer.length > 0 ? toAnswer.length : null;
  return {
    voteId: vote.id,
    mode: vote.mode,
    running,
    onWall: isOnWall(vote, options),
    layout: stage ? "stage" : "list",
    names,
    stage,
    upNext:
      (inRoom && raw
        ? names.find(
            (name) => name.nameId === nextBidVoteName(vote.names, raw.id)?.id,
          )
        : toAnswer.find((name) => name !== stage)) ?? null,
    steps,
    groups: !steps
      ? []
      : inRoom
        ? [{ title: WORDS.everybody, names }]
        : [
            {
              title: WORDS.toAnswer,
              names: others.filter((name) => toAnswer.includes(name)),
            },
            {
              title: WORDS.answered,
              names: others.filter((name) => name.answer !== null),
            },
            {
              title: WORDS.rest,
              names: others.filter((name) => !name.pills),
            },
          ].filter((group) => group.names.length > 0),
    title: steps
      ? `${WORDS.title}, ${WORDS.place(steps.at, steps.of)}`
      : WORDS.title,
    titleLine: [
      WORDS.title,
      left !== null
        ? WORDS.left(left)
        : inRoom && steps
          ? WORDS.place(steps.at, steps.of)
          : null,
    ]
      .filter(Boolean)
      .join(" · "),
    rules: raw && stage ? stageRules(vote, raw, stage, now) : null,
    heading: headingOf(vote, names, now),
    ...runnerActions(vote, raw, options),
  };
}

// ── The names' panel ────────────────────────────────────────────────────────

export interface RushBidVoteNamesTab {
  answer: RushBidVoteAnswer;
  /** "Yes 39". */
  label: string;
  people: RushBidVoteAnswerNames["yes"];
}

/**
 * Who gave each answer, as the panel's tabs. Abstained is left out of a vote
 * nobody abstained in. A person who has left since is out of the list, so a
 * tab counts the people under it.
 */
export function bidVoteNamesTabs(
  names: Pick<RushBidVoteAnswerNames, RushBidVoteAnswer>,
): RushBidVoteNamesTab[] {
  return RUSH_BID_VOTE_ANSWERS.filter(
    (answer) => answer !== "abstain" || names.abstain.length > 0,
  ).map((answer) => ({
    answer,
    label: `${WORDS.tabs[answer]} ${names[answer].length}`,
    people: names[answer],
  }));
}

// ── The way in ──────────────────────────────────────────────────────────────

/**
 * The card at the top of Recruitment while a vote runs: "3 left. Closes
 * tomorrow at 8:00 PM", and what its button says.
 */
export function bidVoteBanner(
  vote: RushBidVote,
  now: Date,
): { voteId: string; title: string; detail: string; take: string } {
  const open = vote.names.some(isOpen);
  const closes = parseInstant(vote.closes_at);
  const left = bidVoteLeft(vote, now);
  const detail =
    vote.mode === "room"
      ? WORDS.votingNow
      : !open || !closes || timeIsUp(vote, now)
        ? WORDS.votingClosed
        : [left > 0 ? WORDS.left(left) : null, bidVoteClosesWords(closes, now)]
            .filter(Boolean)
            .join(". ");
  return {
    voteId: vote.id,
    title: WORDS.title,
    detail,
    take: left > 0 ? WORDS.vote : WORDS.look,
  };
}

/** "Start a vote", while none runs: one that does is the task on top. */
export type RushBidVoteLink = {
  label: string;
  disabled: boolean;
  why: string | null;
};

export function bidVoteLink({
  runs,
  running,
  fetched,
  ready,
  offline,
}: {
  /** `rushPipelineAccess(...).runVote`. */
  runs: boolean;
  /** `useRunningRushBidVote`'s vote: `undefined` until it is read. */
  running: RushBidVote | null | undefined;
  /** Its `isFetched`: the first read has come back, even as a failure. */
  fetched: boolean;
  /** How many are Bid ready (`bidReadyCandidates`). */
  ready: number;
  offline: boolean;
}): RushBidVoteLink | null {
  if (running || !runs) return null;
  const why = offline ? WORDS.offline : ready === 0 ? WORDS.nobodyReady : null;
  return {
    label: WORDS.start,
    // Until the read answers, a vote may be running. One that failed holds
    // nothing: the server refuses a second vote, and the refusal reads again.
    disabled: why !== null || (running === undefined && !fetched),
    why,
  };
}
