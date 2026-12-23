import type { components } from "@repo/api-sdk";
import { parseInstant } from "@repo/formatting";
import {
  RUSH_BID_VOTE_ANSWERS,
  formatRushRatingAverage,
  formatRushRatingCount,
  rushRatingStars,
  type RushBidVoteAnswer,
  type RushBidVoteNamesSeenBy,
} from "@repo/validation";
import {
  RUSH_BID_VOTE_WORDS as WORDS,
  bidVoteUntilWords,
} from "./rush-bid-vote-words";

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
export type RushBidVotePhase =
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
export interface RushBidVotePill {
  answer: RushBidVoteAnswer;
  label: string;
  picked: boolean;
}

export interface RushBidVoteTurnout {
  /** "31 of 47 have voted"; "19 of 47 voted" once closed. */
  line: string;
  /** "Quorum 24", over the bar's mark. */
  quorum: string;
  /** How much of the bar is filled, and where its mark is: 0 to 1. */
  fill: number;
  mark: number;
  /** `warn` once voting closed under the mark. */
  tone: "accent" | "warn";
}

export interface RushBidVoteCount {
  /** "39 yes, 4 no, 1 abstained". */
  line: string;
}

export interface RushBidVoteNameView {
  /** This name in this round: new once it is voted on again. */
  key: string;
  nameId: string;
  round: number;
  candidateId: string;
  /** Its place in the list, from 1. */
  number: number;
  name: string;
  /** "Class of 2029", "Brandon Yee's prospect": one line on web, two on the phone. */
  meta: string[];
  /** `lit` of the five stars, `average` "4.5", `count` "14 ratings". */
  rating: { lit: number; average: string; count: string } | null;
  phase: RushBidVotePhase;
  /** Where it stands, unless it is open: "Passed", "Not open yet". */
  outcome: string | null;
  /**
   * At the end of its row in the list beside the stage: a mark, or a word
   * ("Voting", "Skipped", "No result"). `spoken` is all of the row.
   */
  rail: {
    mark: "passed" | "notPassed" | null;
    word: string | null;
    spoken: string;
  };
  /** The viewer's three answers (two when nobody may abstain). */
  pills: RushBidVotePill[] | null;
  /**
   * What its row in a list says: "31 of 47 voted" while voting is open, then
   * what came of it, "Too few voted" with the `turnout` it had. A row with
   * `pills` has it too when the viewer runs the vote, so draw both.
   */
  line: string | null;
  /** The quorum bar: while voting is open, and when too few voted. */
  turnout: RushBidVoteTurnout | null;
  /** Yes and no, to whoever may see them. */
  count: RushBidVoteCount | null;
  /** The viewer may read who gave each answer (`useRushBidVoteNames`). */
  opensNames: boolean;
  /**
   * Its count and names are for whoever runs votes alone. Draw them with a
   * lock, and on a page others may be looking at only once they are asked for.
   */
  hushed: boolean;
}

export interface RushBidVoteChip {
  label: string;
  symbol: "lock" | "people" | "clock" | null;
}

export interface RushBidVoteView {
  voteId: string;
  mode: RushBidVote["mode"];
  running: boolean;
  /** One name at a time, or every name in a list. */
  layout: "stage" | "list";
  /** The names are listed beside the stage: a vote in the room with several. */
  rail: boolean;
  names: RushBidVoteNameView[];
  /** The name on the stage; `null` in a list. */
  stage: RushBidVoteNameView | null;
  /** "3 of 6" while a vote in the room runs. */
  place: string | null;
  /** "3 left": names in a day vote waiting on the viewer. */
  left: string | null;
  /** The phone's title: "Bid vote · 3 left". */
  titleLine: string;
  chips: {
    pass: RushBidVoteChip | null;
    seenBy: RushBidVoteChip | null;
    until: RushBidVoteChip | null;
  };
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
const OUTCOMES: Record<RushBidVotePhase, string | null> = {
  waiting: WORDS.notOpenYet,
  voting: null,
  counting: WORDS.votingClosed,
  short: WORDS.tooFew,
  passed: WORDS.passed,
  notPassed: WORDS.notPassed,
  skipped: WORDS.skipped,
  none: WORDS.noResult,
};

/** What each phase says in the list beside the stage. A result is a mark there, and a name still to come says nothing. */
const RAIL_WORDS: Partial<Record<RushBidVotePhase, string>> = {
  voting: WORDS.voting,
  skipped: WORDS.skipped,
  none: WORDS.noResult,
};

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
 * Where every name stands. It never comes back to what it was: a name opened
 * again is in its next round.
 */
function standingOf(vote: RushBidVote): string {
  return vote.names
    .map((name) => `${bidVoteNameKey(name)}:${name.status}`)
    .join("/");
}

/** Chooses a name to look at, for `rushBidVoteView`'s `pick`. */
export function pickBidVoteName(
  vote: RushBidVote,
  nameId: string,
): RushBidVotePick {
  return { nameId, during: standingOf(vote) };
}

/**
 * The name on the stage: the one chosen, while the vote stands where it did;
 * else the open one; else the last to be open, which stays up until the next
 * name opens; else the first name still to come.
 */
function shownName(
  vote: RushBidVote,
  { pick, opened }: RushBidVoteViewOptions,
): RushBidVoteName | null {
  const { names } = vote;
  const chosen =
    pick && pick.during === standingOf(vote)
      ? names.find((name) => name.id === pick.nameId)
      : undefined;
  return (
    chosen ??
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

function metaOf(name: RushBidVoteName, viewerId: string | null): string[] {
  const meta: string[] = [];
  if (name.class_year !== null) meta.push(WORDS.classOf(name.class_year));
  if (name.owner_id !== null && name.owner_id === viewerId) {
    meta.push(WORDS.yourProspect);
  } else if (name.owner_name) meta.push(WORDS.prospectOf(name.owner_name));
  return meta;
}

function ratingOf(name: RushBidVoteName): RushBidVoteNameView["rating"] {
  if (!name.rating_count || name.rating_average == null) return null;
  return {
    lit: rushRatingStars(name.rating_average),
    average: formatRushRatingAverage(name.rating_average),
    count: formatRushRatingCount(name.rating_count),
  };
}

const share = (part: number, whole: number) =>
  whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;

function turnoutOf(
  name: RushBidVoteName,
  phase: RushBidVotePhase,
): RushBidVoteTurnout | null {
  const { eligible, quorum_needed: needed, voted } = name;
  if (phase !== "voting" && phase !== "short") return null;
  if (eligible === null || needed === null) return null;
  return {
    line:
      phase === "voting"
        ? WORDS.haveVoted(voted, eligible)
        : WORDS.voted(voted, eligible),
    quorum: WORDS.quorum(needed),
    fill: share(voted, eligible),
    mark: share(needed, eligible),
    tone: phase === "short" ? "warn" : "accent",
  };
}

function nameView(
  name: RushBidVoteName,
  at: number,
  vote: RushBidVote,
  { now, viewerId, bigScreen = false }: RushBidVoteViewOptions,
): RushBidVoteNameView {
  const phase = phaseOf(name, timeIsUp(vote, now));
  const settled = phase === "passed" || phase === "notPassed";
  const outcome = OUTCOMES[phase];
  const turnout = turnoutOf(name, phase);
  const counts = settled ? bidVoteCounts(name) : null;
  const row =
    phase === "voting" && name.eligible !== null
      ? WORDS.voted(name.voted, name.eligible)
      : outcome;
  const answers =
    phase === "voting" &&
    name.viewer_can_answer &&
    !(bigScreen && vote.mode === "room" && vote.viewer_runs);
  const railWord = RAIL_WORDS[phase] ?? null;
  return {
    key: bidVoteNameKey(name),
    nameId: name.id,
    round: name.round,
    candidateId: name.candidate_id,
    number: at + 1,
    name: name.display_name,
    meta: metaOf(name, viewerId),
    rating: ratingOf(name),
    phase,
    outcome,
    rail: {
      mark: settled ? phase : null,
      word: railWord,
      spoken: [name.display_name, railWord ?? outcome]
        .filter(Boolean)
        .join(", "),
    },
    pills: answers
      ? RUSH_BID_VOTE_ANSWERS.filter(
          (answer) => answer !== "abstain" || name.can_abstain === true,
        ).map((answer) => ({
          answer,
          label: WORDS.answers[answer],
          picked: name.viewer_answer === answer,
        }))
      : null,
    line: answers && !vote.viewer_runs ? null : row,
    turnout,
    count: counts
      ? { line: WORDS.count(counts.yes, counts.no, counts.abstain) }
      : null,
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

function chipsOf(
  vote: RushBidVote,
  shown: RushBidVoteName | null,
  voting: boolean,
  now: Date,
): RushBidVoteView["chips"] {
  const percent =
    shown?.pass_percent ?? agreed(vote.names, (name) => name.pass_percent);
  const seenBy: RushBidVoteNamesSeenBy | null =
    shown?.names_seen_by ?? agreed(vote.names, (name) => name.names_seen_by);
  const closes = parseInstant(vote.closes_at);
  return {
    pass:
      percent === null ? null : { label: WORDS.toPass(percent), symbol: null },
    seenBy:
      seenBy === null
        ? null
        : {
            label: WORDS.seenBy[seenBy],
            symbol: seenBy === "nobody" ? "lock" : "people",
          },
    until:
      voting && closes
        ? { label: bidVoteUntilWords(closes, now), symbol: "clock" }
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
    ? action("next", WORDS.next(next.display_name), {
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
  const running = vote.status === "open";
  const inRoom = running && vote.mode === "room";
  const layout = inRoom || vote.names.length === 1 ? "stage" : "list";
  const shown = layout === "stage" ? shownName(vote, options) : null;
  const names = vote.names.map((name, at) => nameView(name, at, vote, options));
  const stage = names.find((name) => name.nameId === shown?.id) ?? null;
  const several = names.length > 1;
  const place =
    inRoom && several && stage ? WORDS.place(stage.number, names.length) : null;
  const waiting = layout === "list" ? bidVoteLeft(vote, options.now) : 0;
  const left = waiting > 0 ? WORDS.left(waiting) : null;
  const voting = names.some((name) => name.phase === "voting");
  return {
    voteId: vote.id,
    mode: vote.mode,
    running,
    layout,
    rail: inRoom && several,
    names,
    stage,
    place,
    left,
    titleLine: [WORDS.title, left ?? place].filter(Boolean).join(" · "),
    chips: chipsOf(vote, shown, voting, options.now),
    ...runnerActions(vote, shown, options),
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
  names: RushBidVoteAnswerNames,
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

/** The row at the top of Recruitment while a vote runs: "3 left · Until 8:00 PM tomorrow". */
export function bidVoteBanner(
  vote: RushBidVote,
  now: Date,
): { voteId: string; title: string; detail: string } {
  const open = vote.names.some(isOpen);
  const closes = parseInstant(vote.closes_at);
  const left = bidVoteLeft(vote, now);
  const detail =
    vote.mode === "room"
      ? WORDS.votingNow
      : !open || !closes || timeIsUp(vote, now)
        ? WORDS.votingClosed
        : [left > 0 ? WORDS.left(left) : null, bidVoteUntilWords(closes, now)]
            .filter(Boolean)
            .join(" · ");
  return { voteId: vote.id, title: WORDS.title, detail };
}

/** Bid ready's link on the board: starts a vote, or opens the one running. */
export type RushBidVoteLink =
  | { opens: "vote"; label: string; voteId: string }
  | { opens: "start"; label: string; disabled: boolean; why: string | null };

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
  if (running) {
    return { opens: "vote", label: WORDS.title, voteId: running.id };
  }
  if (!runs) return null;
  const why = offline ? WORDS.offline : ready === 0 ? WORDS.nobodyReady : null;
  return {
    opens: "start",
    label: WORDS.start,
    // Until the read answers, a vote may be running. One that failed holds
    // nothing: the server refuses a second vote, and the refusal reads again.
    disabled: why !== null || (running === undefined && !fetched),
    why,
  };
}
