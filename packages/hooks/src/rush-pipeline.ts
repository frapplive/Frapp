import {
  can,
  type RushBidState,
  RUSH_CLOSED_REASON_LABELS,
  formatRushRatingAverage,
  formatRushRatingCount,
  type RushClosedReason,
  type RushStageCategory,
} from "@repo/validation";

/**
 * The recruitment pipeline's pure rules (#5924, `spec/behavior/rush.md`
 * § Pipeline), shared by web's Rush page and the phone's Rush screens so the
 * two draw the same columns, gate the same controls and say the same words.
 */

export interface RushStageView {
  id: string;
  key: string;
  label: string;
  category: RushStageCategory;
  position: number;
  hidden: boolean;
}

export interface RushCandidateLike {
  id: string;
  stage: string;
  closed_reason?: RushClosedReason | null;
  /** Bid given and joined place a prospect past their stage. */
  bid_state?: RushBidState;
  created_at: string;
}

/**
 * What the viewer may do in the pipeline, from `useMyPermissions()`. Unlike
 * the chat card, an unread permission list allows nothing: the pipeline is a
 * page the viewer opened on purpose, and it waits for the read.
 */
export interface RushPipelineAccess {
  /** Open the pipeline at all: `members:view` and `rush:view`. */
  view: boolean;
  /** Add a prospect (`rush:add`). */
  add: boolean;
  /** Move a prospect between stages (`rush:add`). */
  move: boolean;
  /** Tag a prospect and write notes (`rush:notes`). */
  writeNotes: boolean;
  /** Read notes (`rush:read_notes`). */
  readNotes: boolean;
  /** Rate a prospect (`rush:vote`). */
  rate: boolean;
  /** Mark a bid given, said no or joined, and undo a mark (`rush:bid`). */
  bid: boolean;
  /** Run a vote on bids and see its counts (`rush:run_vote`). */
  runVote: boolean;
  /** Invite a prospect to the chapter on Frapp (`members:invite`). */
  invite: boolean;
  /** See rating averages (`rush:view_results`). */
  viewResults: boolean;
  /** Edit stages and tags; delete anyone's note (`rush:manage`). */
  manage: boolean;
  /** Open the bounty board: earn on it (`rush:add`) or run it. */
  bounties: boolean;
  /** Post bounties and check what is turned in (`rush:bounties`). */
  runBounties: boolean;
}

export function rushPipelineAccess(
  permissions: readonly string[] | null | undefined,
): RushPipelineAccess {
  const view =
    can("members:view", permissions) && can("rush:view", permissions);
  const may = (key: string) => view && can(key, permissions);
  return {
    view,
    add: may("rush:add"),
    move: may("rush:add"),
    writeNotes: may("rush:notes"),
    readNotes: may("rush:read_notes"),
    rate: may("rush:vote"),
    bid: may("rush:bid"),
    runVote: may("rush:run_vote"),
    invite: may("members:invite"),
    viewResults: may("rush:view_results"),
    manage: may("rush:manage"),
    bounties: may("rush:add") || may("rush:bounties"),
    runBounties: may("rush:bounties"),
  };
}

/** Stages a prospect can be counted against: `category` and `key`. */
interface RushStageKeyLike {
  key: string;
  category: RushStageCategory;
}

/** Every Closed stage as one group, whatever a chapter calls them. */
export const RUSH_CLOSED_LABEL = "Closed";

/** What each bid state says, wherever a screen names it. */
export const RUSH_BID_STATE_WORDS = {
  extended: "Bid given",
  accepted: "Joined",
  declined: "Said no",
} as const satisfies Record<Exclude<RushBidState, "none">, string>;

/**
 * Where a prospect stands, which is where every screen puts them: joined,
 * else closed, else given a bid, else open in their stage. Joined people are
 * not closed, whatever stage they were in. Closed comes before a bid given,
 * so closing a prospect takes them off the board.
 */
export type RushStanding = "open" | "given" | "joined" | "closed";

export function rushStanding(
  candidate: Pick<RushCandidateLike, "stage" | "bid_state">,
  stages: readonly RushStageKeyLike[],
): RushStanding {
  if (candidate.bid_state === "accepted") return "joined";
  const stage = stages.find((each) => each.key === candidate.stage);
  if (stage?.category === "closed") return "closed";
  return candidate.bid_state === "extended" ? "given" : "open";
}

/**
 * Whether they joined the chapter on Frapp from an invite, which marks them
 * joined with nobody's name. A join with no account linked is an older record
 * of an answer by email, not of someone on Frapp.
 */
export function rushJoinedByInvite(candidate: {
  bid_answered_via: "member" | "pnm" | "system" | null;
  user_id: string | null;
}): boolean {
  return candidate.bid_answered_via === "pnm" && candidate.user_id !== null;
}

/** One column of the pipeline: a working stage, or a group of prospects. */
export interface RushBoardColumn<S extends RushStageView = RushStageView> {
  /** A stage's key, or the group's own id, which no stage's key can be. */
  id: string;
  label: string;
  /** `stage` is one working stage; the rest are {@link RushStanding}s. */
  kind: "stage" | Exclude<RushStanding, "open">;
  /**
   * The stages the column holds: its own, or every Closed one. None for Bid
   * given and Joined, which only a mark puts anyone in.
   */
  stages: S[];
}

/**
 * Whether a mark placed this prospect past their stage, so a card isn't
 * dragged between columns. Their stage still changes from their page.
 */
export function rushPlacedByBid(
  candidate: Pick<RushCandidateLike, "bid_state">,
): boolean {
  return (
    candidate.bid_state === "extended" || candidate.bid_state === "accepted"
  );
}

/**
 * The pipeline's columns, in order: each visible working stage, then Bid
 * given and Joined while anyone is in them, then one Closed column for every
 * Closed stage. A hidden stage that still holds prospects keeps its column,
 * so nobody goes missing; an empty hidden one is left out. The phone's list
 * holds all of them; web's board and the Summary draw
 * {@link rushOpenColumns}.
 */
export function rushBoardColumns<S extends RushStageView>(
  stages: readonly S[],
  candidates: readonly RushCandidateLike[],
): RushBoardColumn<S>[] {
  const occupied = new Set<string>();
  const standings = new Set<RushStanding>();
  for (const candidate of candidates) {
    const standing = rushStanding(candidate, stages);
    standings.add(standing);
    if (standing === "open" || standing === "closed") {
      occupied.add(candidate.stage);
    }
  }
  const shown = stages.filter(
    (stage) => !stage.hidden || occupied.has(stage.key),
  );
  const closed = shown.filter((stage) => stage.category === "closed");
  const group = (
    kind: "given" | "joined" | "closed",
    id: string,
    label: string,
    held: S[] = [],
  ): RushBoardColumn<S> => ({ id, label, kind, stages: held });
  return [
    ...shown
      .filter((stage) => stage.category !== "closed")
      .map((stage): RushBoardColumn<S> => ({
        id: stage.key,
        label: stage.label,
        kind: "stage",
        stages: [stage],
      })),
    ...(standings.has("given")
      ? [group("given", "bid-given", RUSH_BID_STATE_WORDS.extended)]
      : []),
    ...(standings.has("joined")
      ? [group("joined", "bid-joined", RUSH_BID_STATE_WORDS.accepted)]
      : []),
    ...(closed.length > 0
      ? [group("closed", "closed", RUSH_CLOSED_LABEL, closed)]
      : []),
  ];
}

/** The columns of prospects still in play: the working stages and Bid given. */
export function rushOpenColumns<S extends RushStageView>(
  columns: readonly RushBoardColumn<S>[],
): RushBoardColumn<S>[] {
  return columns.filter(
    (column) => column.kind === "stage" || column.kind === "given",
  );
}

/** Stages a prospect can be moved into by hand: every visible one. */
export function rushMovableStages<S extends RushStageView>(
  stages: readonly S[],
): S[] {
  return stages.filter((stage) => !stage.hidden);
}

/**
 * The prospects in each column, newest first, keyed by column id. Pass every
 * column of {@link rushBoardColumns}: a prospect whose stage none of them
 * holds (it can't happen through the API, which never deletes a stage) lands
 * in the first one rather than vanishing.
 */
export function rushCandidatesByColumn<C extends RushCandidateLike>(
  columns: readonly RushBoardColumn[],
  candidates: readonly C[],
): Map<string, C[]> {
  const stages = columns.flatMap((column) => column.stages);
  const columnOf = new Map<string, string>();
  const groupOf = new Map<string, string>();
  for (const column of columns) {
    for (const stage of column.stages) columnOf.set(stage.key, column.id);
    if (column.kind !== "stage") groupOf.set(column.kind, column.id);
  }
  const fallback = columns[0]?.id;
  const out = new Map<string, C[]>(columns.map((column) => [column.id, []]));
  const sorted = [...candidates].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  for (const candidate of sorted) {
    const id =
      groupOf.get(rushStanding(candidate, stages)) ??
      columnOf.get(candidate.stage) ??
      fallback;
    if (id) out.get(id)?.push(candidate);
  }
  return out;
}

/** How many prospects are still in play, joined and closed. */
export function rushProspectCounts(
  stages: readonly RushStageKeyLike[],
  candidates: readonly Pick<RushCandidateLike, "stage" | "bid_state">[],
): { open: number; joined: number; closed: number } {
  const counts = { open: 0, joined: 0, closed: 0 };
  for (const candidate of candidates) {
    const standing = rushStanding(candidate, stages);
    counts[standing === "given" ? "open" : standing] += 1;
  }
  return counts;
}

/**
 * Why a closed prospect is closed: "Said no to a bid" for one who did, in
 * place of the reason that mark gave them; otherwise the reason itself, which
 * a later one (they withdrew) also is. `null` with none.
 */
export function rushClosedReasonLabel(
  candidate: Pick<RushCandidateLike, "closed_reason" | "bid_state">,
): string | null {
  const reason = candidate.closed_reason ?? null;
  if (
    candidate.bid_state === "declined" &&
    (reason === null || reason === "not_interested")
  ) {
    return "Said no to a bid";
  }
  return reason === null ? null : RUSH_CLOSED_REASON_LABELS[reason];
}

/** A stage's name for a prospect, with the reason when it is Closed. */
export function rushStageLabel(
  stages: readonly RushStageView[],
  candidate: Pick<RushCandidateLike, "stage" | "closed_reason" | "bid_state">,
): string {
  const stage = stages.find((s) => s.key === candidate.stage);
  const label = stage?.label ?? "Unknown stage";
  const reason =
    stage?.category === "closed" ? rushClosedReasonLabel(candidate) : null;
  return reason ? `${label} · ${reason}` : label;
}

/**
 * Where a prospect is on the board, in words: "Bid given" and "Joined" for
 * someone a mark placed there, else their stage (`rushStageLabel`).
 */
export function rushStandingLabel(
  stages: readonly RushStageView[],
  candidate: Pick<RushCandidateLike, "stage" | "closed_reason" | "bid_state">,
): string {
  switch (rushStanding(candidate, stages)) {
    case "given":
      return RUSH_BID_STATE_WORDS.extended;
    case "joined":
      return RUSH_BID_STATE_WORDS.accepted;
    default:
      return rushStageLabel(stages, candidate);
  }
}

/**
 * "3.7" and "from 6 ratings", or no figure and "No ratings yet"; `null` when
 * the viewer can't see results (the field is absent), so nothing is drawn
 * rather than a misleading zero.
 */
export function rushRatingSummary(candidate: {
  rating_average?: number | null;
  rating_count?: number;
}): { average: string | null; from: string } | null {
  if (candidate.rating_count === undefined) return null;
  if (candidate.rating_count === 0 || candidate.rating_average == null) {
    return { average: null, from: "No ratings yet" };
  }
  return {
    average: formatRushRatingAverage(candidate.rating_average),
    from: `from ${formatRushRatingCount(candidate.rating_count)}`,
  };
}

/**
 * Who may see a prospect's Notes section, and what it offers; `null` hides
 * it. Nobody reads or writes notes about themselves (`rush.md` § Notes), so
 * a prospect linked to the viewer's own account shows none, whatever keys
 * they hold; while the viewer's id is unknown, a linked prospect shows none
 * either. Otherwise it shows to a role that reads (`rush:read_notes`) or
 * writes (`rush:notes`) notes.
 */
export function rushNotesMode(
  access: Pick<RushPipelineAccess, "readNotes" | "writeNotes">,
  candidateUserId: string | null,
  viewerId: string | null,
): { read: boolean; write: boolean } | null {
  if (
    candidateUserId !== null &&
    (viewerId === null || candidateUserId === viewerId)
  ) {
    return null;
  }
  if (!access.readNotes && !access.writeNotes) return null;
  return { read: access.readNotes, write: access.writeNotes };
}

/** A prospect's tags, in the chapter's list order; unknown ids drop out. */
export function rushAppliedTags<T extends { id: string }>(
  tagIds: readonly string[],
  tags: readonly T[],
): T[] {
  const on = new Set(tagIds);
  return tags.filter((tag) => on.has(tag.id));
}

/** Who added a prospect: a member, or their own interest form (#5977). */
export interface RushCandidateAdder {
  created_by_name: string | null;
  origin?: "manual" | "pnm";
}

/** A row's meta line: "Added by Moiz Steenhuis" or "From the sign-up form". */
export function rushAddedByLine(candidate: RushCandidateAdder): string {
  return candidate.origin === "pnm" || candidate.created_by_name === null
    ? "From the sign-up form"
    : `Added by ${candidate.created_by_name}`;
}
