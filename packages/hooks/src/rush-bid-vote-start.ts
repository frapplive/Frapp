import {
  RUSH_BID_VOTE_MAX_DAYS,
  RUSH_BID_VOTE_MIN_MINUTES,
  RUSH_BID_VOTE_RESULTS_MAX,
  type RushBidVoteStartMode,
} from "@repo/validation";
import {
  RUSH_BID_VOTE_START_WORDS as WORDS,
  RUSH_BID_VOTE_WORDS,
} from "./rush-bid-vote-words";
import {
  formatScheduleTime,
  pickedDayRange,
  pickedTimeProblem,
  pickedTimeWord,
  scheduleAtParts,
  scheduleParts,
  type PickedTimeLimits,
} from "./scheduled-message-times";
import { formatDayWord } from "./up-next";
import type { RushPipelineCandidate, RushStage } from "./use-rush-pipeline";

/**
 * Start a vote's popover and Enter a result (#7674, `spec/behavior/rush.md`
 * § Voting on bids), for web's board and the phone's: who goes into a vote,
 * the closing time it suggests and its limits, and what holds each button.
 */

type ReadyCandidate = Pick<
  RushPipelineCandidate,
  | "id"
  | "stage"
  | "closed_reason"
  | "withdrew"
  | "user_id"
  | "bid_state"
  | "created_at"
>;
type ReadyStage = Pick<RushStage, "key" | "category" | "hidden" | "position">;

const before = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);

/**
 * Who is Bid ready now, in the vote's order: the stages left to right, newest
 * first in each. A prospect linked to a Frapp account has joined, whatever
 * their mark says. The database decides again as the vote starts
 * (`rush_bid_ready_candidates`, `20261223071531_bid_votes.sql`); change both
 * together.
 */
export function bidReadyCandidates<C extends ReadyCandidate>(
  candidates: readonly C[],
  stages: readonly ReadyStage[],
): C[] {
  const order = new Map(
    stages
      .filter((stage) => stage.category === "bid_ready" && !stage.hidden)
      .sort((a, b) => a.position - b.position || before(a.key, b.key))
      .map((stage, at) => [stage.key, at]),
  );
  const at = (candidate: C) => order.get(candidate.stage) ?? 0;
  return candidates
    .filter(
      (candidate) =>
        order.has(candidate.stage) &&
        candidate.closed_reason === null &&
        !candidate.withdrew &&
        candidate.user_id === null &&
        candidate.bid_state !== "extended" &&
        candidate.bid_state !== "accepted",
    )
    .sort(
      (a, b) =>
        at(a) - at(b) ||
        Date.parse(b.created_at) - Date.parse(a.created_at) ||
        before(b.id, a.id),
    );
}

// ── Start ───────────────────────────────────────────────────────────────────

/** What the popover holds until Start: a date and a time field's own text. */
export interface BidVoteStartDraft {
  mode: RushBidVoteStartMode;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`. */
  time: string;
}

/** 8:00 PM, when an evening's day-long vote closes. */
const SUGGESTED_HOUR = 20;
const LIMITS: PickedTimeLimits = {
  minutes: RUSH_BID_VOTE_MIN_MINUTES,
  days: RUSH_BID_VOTE_MAX_DAYS,
};

/** The popover as it opens: open until tomorrow at 8:00 PM, on this device. */
export function bidVoteStartDraft(now: Date): BidVoteStartDraft {
  const closes = new Date(now);
  closes.setDate(closes.getDate() + 1);
  closes.setHours(SUGGESTED_HOUR, 0, 0, 0);
  return { mode: "until", ...scheduleParts(closes) };
}

export interface BidVoteStart {
  /**
   * The closing time's pill: "Tomorrow at 8:00 PM", "Friday at 8:00 PM", the
   * days the vote's own chip names; `null` while unreadable.
   */
  untilLabel: string | null;
  /** The first and last day its picker offers. */
  days: { first: string; last: string };
  /** What is wrong with the closing time, as a sentence for its field. */
  timeProblem: string | null;
  disabled: boolean;
  /** Why Start is greyed; `null` when it isn't, or while it is being sent. */
  why: string | null;
  /** What Start sends; `null` while it is greyed. */
  send: { mode: RushBidVoteStartMode; closes_at?: string } | null;
}

/** What the popover draws of its draft, and what Start would send. */
export function bidVoteStart(
  draft: BidVoteStartDraft,
  {
    now,
    ready,
    offline = false,
    busy = false,
  }: { now: Date; ready: number; offline?: boolean; busy?: boolean },
): BidVoteStart {
  const closes = scheduleAtParts(draft.date, draft.time);
  const until = draft.mode === "until";
  const why = offline
    ? RUSH_BID_VOTE_WORDS.offline
    : ready === 0
      ? RUSH_BID_VOTE_WORDS.nobodyReady
      : until
        ? pickedTimeWord(closes, now, LIMITS)
        : null;
  const disabled = busy || why !== null;
  return {
    untilLabel: Number.isNaN(closes.getTime())
      ? null
      : `${formatDayWord(closes, now)} at ${formatScheduleTime(closes)}`,
    days: pickedDayRange(now, RUSH_BID_VOTE_MAX_DAYS),
    timeProblem: until ? pickedTimeProblem(closes, now, LIMITS) : null,
    disabled,
    why,
    send: disabled
      ? null
      : until
        ? { mode: "until", closes_at: closes.toISOString() }
        : { mode: "room" },
  };
}

// ── Enter a result ──────────────────────────────────────────────────────────

/** What was picked of each prospect, by id: `true` is Passed. */
export type BidVoteResultsDraft = Readonly<Record<string, boolean>>;

/** The draft with one pick made, changed, or taken back by picking it again. */
export function withBidVoteResult(
  draft: BidVoteResultsDraft,
  candidateId: string,
  passed: boolean,
): BidVoteResultsDraft {
  const { [candidateId]: was, ...rest } = draft;
  return was === passed ? rest : { ...rest, [candidateId]: passed };
}

export interface BidVoteResults<C> {
  rows: { candidate: C; passed: boolean | null }[];
  disabled: boolean;
  /** Why Save is greyed; `null` when it isn't, or while it is being sent. */
  why: string | null;
  /** What Save sends; `null` while it is greyed. */
  send: { candidate_id: string; passed: boolean }[] | null;
}

/**
 * The people who are Bid ready, each with what was picked. Someone who stopped
 * being Bid ready while this was open is no longer listed or sent.
 */
export function bidVoteResults<C extends Pick<RushPipelineCandidate, "id">>(
  draft: BidVoteResultsDraft,
  ready: readonly C[],
  { offline = false, busy = false }: { offline?: boolean; busy?: boolean } = {},
): BidVoteResults<C> {
  const rows = ready.map((candidate) => ({
    candidate,
    passed: draft[candidate.id] ?? null,
  }));
  const results = rows.flatMap(({ candidate, passed }) =>
    passed === null ? [] : [{ candidate_id: candidate.id, passed }],
  );
  const why = offline
    ? RUSH_BID_VOTE_WORDS.offline
    : results.length === 0
      ? WORDS.pickResult
      : results.length > RUSH_BID_VOTE_RESULTS_MAX
        ? WORDS.tooMany(RUSH_BID_VOTE_RESULTS_MAX)
        : null;
  const disabled = busy || why !== null;
  return { rows, disabled, why, send: disabled ? null : results };
}
