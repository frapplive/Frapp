import { rushReopenStage } from "@repo/validation";
import { rushClosedStages } from "./rush-close";
import { rushMoveTargets } from "./rush-move";
import {
  rushJoinedByInvite,
  rushMovableStages,
  rushStanding,
  type RushPipelineAccess,
  type RushStageView,
} from "./rush-pipeline";
import { rushNextStage, RUSH_PROSPECT_WORDS } from "./rush-prospect";
import type { RushMark, RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * What a prospect's header offers, as data: the one main button and the rows
 * behind "...", in order and with their words. Web's prospect pane and the
 * phone's prospect screen draw the same answer, and web's board asks
 * {@link rushCanMarkJoined} for its ring.
 */

/**
 * A mark, the invite, or a move; each app gives each kind its symbol. Said no
 * is taken back by its toast's Undo, or by giving the bid again, so it has no
 * action of its own.
 */
export type RushProspectActionKind =
  Exclude<RushMark, "notSaidNo"> | "invite" | "close" | "reopen" | "move";

export type RushProspectAction<S extends RushStageView = RushStageView> = {
  kind: RushProspectActionKind;
  label: string;
  /** What a press is recorded as; a stage's own name never is. */
  track: string;
  /**
   * Where Close prospect, Reopen or a move sends them: one stage, or the
   * Closed ones the question asks between. Empty for the rest.
   */
  stages: S[];
};

/** The actions' words, one home for both apps. */
export const RUSH_ACTION_WORDS = {
  bidGiven: "Mark bid given",
  joined: "Mark joined",
  saidNo: "Said no",
  bidNotGiven: "Bid not given",
  notJoined: "Not joined",
  invite: "Invite to Frapp",
  /** While one they haven't used is out. */
  inviteAgain: "Invite again",
  close: "Close prospect",
  reopen: "Reopen",
} as const satisfies Record<
  Exclude<RushProspectActionKind, "move"> | "inviteAgain",
  string
>;

/** What a refused mark says it didn't do. */
export const RUSH_MARK_FAILED: Record<RushMark, string> = {
  bidGiven: "Couldn't mark the bid given",
  bidNotGiven: "Couldn't undo the bid",
  saidNo: "Couldn't mark that they said no",
  notSaidNo: "Couldn't undo that they said no",
  joined: "Couldn't mark them joined",
  notJoined: "Couldn't undo that they joined",
};

type ActionCandidate = Pick<
  RushPipelineCandidate,
  | "id"
  | "stage"
  | "closed_reason"
  | "bid_state"
  | "bid_answered_via"
  | "user_id"
  | "created_at"
  | "withdrew"
  | "invite"
>;

/**
 * Whether the viewer marks this prospect's bid: `rush:bid`, and nobody marks
 * their own.
 */
function canMark(
  candidate: Pick<RushPipelineCandidate, "user_id">,
  access: Pick<RushPipelineAccess, "bid">,
  viewerId: string | null,
): boolean {
  return access.bid && (viewerId === null || candidate.user_id !== viewerId);
}

/** Whether a board card carries the ring that marks its prospect joined. */
export function rushCanMarkJoined(
  candidate: Pick<RushPipelineCandidate, "stage" | "bid_state" | "user_id">,
  stages: readonly RushStageView[],
  access: Pick<RushPipelineAccess, "bid">,
  viewerId: string | null,
): boolean {
  return (
    rushStanding(candidate, stages) === "given" &&
    canMark(candidate, access, viewerId)
  );
}

/**
 * Whether the prospect is already in the chapter on Frapp: they joined from
 * an invite, or the account linked to them is a member's. `null` until the
 * roster is read, when the answer hangs on it.
 */
export function rushProspectIsMember(
  candidate: Pick<RushPipelineCandidate, "bid_answered_via" | "user_id">,
  roster: readonly { user_id: string }[] | undefined,
): boolean | null {
  if (candidate.user_id === null) return false;
  if (rushJoinedByInvite(candidate)) return true;
  if (roster === undefined) return null;
  return roster.some((member) => member.user_id === candidate.user_id);
}

/**
 * The header's main button and its "..." rows.
 *
 * - **Open, no bid.** Mark bid given is the main button in a `bid_ready`
 *   stage and a row elsewhere; the next stage is the main button whenever it
 *   isn't.
 * - **Bid given.** Mark joined, then Said no, Bid not given and Invite to
 *   Frapp as rows.
 * - **Joined.** Invite to Frapp, with Not joined as the one row. Once an
 *   invite is out, sending another is a row too.
 * - **Closed.** Reopen, unless a bid still given takes the main button.
 *
 * Close prospect is a row on anyone neither closed nor joined. The other
 * stages are rows for someone their stage places: a move changes nothing you
 * see on one a mark placed. An action the viewer's role can't take is left
 * out, and so is the invite for someone who withdrew. Under a hold (`writable`
 * false) the rows go, and the main button stays for the app to grey with the
 * reason.
 */
export function rushProspectActions<S extends RushStageView>({
  candidate,
  stages,
  access,
  viewerId,
  isMember,
  writable,
}: {
  candidate: ActionCandidate;
  stages: readonly S[];
  access: Pick<RushPipelineAccess, "bid" | "move" | "invite">;
  viewerId: string | null;
  /** `rushProspectIsMember`'s answer; not known yet offers no invite. */
  isMember: boolean | null;
  writable: boolean;
}): { main: RushProspectAction<S> | null; more: RushProspectAction<S>[] } {
  const standing = rushStanding(candidate, stages);
  const state = candidate.bid_state;
  const marks = canMark(candidate, access, viewerId);
  const act = (
    kind: Exclude<RushProspectActionKind, "move">,
    to: S[] = [],
    label: string = RUSH_ACTION_WORDS[kind],
  ): RushProspectAction<S> => ({
    kind,
    label,
    track: `rush-prospect-pane: ${label.toLowerCase()}`,
    stages: to,
  });
  const moveTo = (stage: S): RushProspectAction<S> => ({
    kind: "move",
    label: RUSH_PROSPECT_WORDS.moveTo(stage.label),
    track: "rush-prospect-pane: move to",
    stages: [stage],
  });

  // An invite marks them joined when they use it, so it takes both keys.
  const invited = candidate.invite?.pending === true;
  const invite =
    access.invite && access.bid && isMember === false && !candidate.withdrew
      ? [act("invite", [], invited ? RUSH_ACTION_WORDS.inviteAgain : undefined)]
      : [];
  const reopenTo =
    standing === "closed" && access.move ? rushReopenStage(stages) : undefined;
  const reopen = reopenTo ? [act("reopen", [reopenTo])] : [];

  // What takes the main button, in order, and the rows this state adds.
  const first: RushProspectAction<S>[] = [];
  const rows: RushProspectAction<S>[] = [];
  if (state === "accepted") {
    (invited ? rows : first).push(...invite);
    if (marks) rows.push(act("notJoined"));
  } else if (state === "extended") {
    if (marks) {
      first.push(act("joined"));
      rows.push(act("saidNo"), act("bidNotGiven"));
    }
    if (standing === "given") rows.push(...invite);
  } else if (marks && (standing === "open" || state === "declined")) {
    const ready =
      stages.find((stage) => stage.key === candidate.stage)?.category ===
      "bid_ready";
    (ready ? first : rows).push(act("bidGiven"));
  }
  const next =
    standing === "open" && access.move
      ? rushNextStage(candidate, stages)
      : null;
  const main = first[0] ?? reopen[0] ?? (next ? moveTo(next) : null);
  if (!writable) return { main, more: [] };

  const closeInto =
    access.move && (standing === "open" || standing === "given")
      ? rushClosedStages(stages)
      : [];
  if (closeInto.length > 0) rows.push(act("close", closeInto));
  rows.push(...reopen);
  if (access.move && (standing === "open" || standing === "closed")) {
    rows.push(
      ...rushMoveTargets(candidate, rushMovableStages(stages))
        .filter((stage) => standing === "closed" || stage.category !== "closed")
        .map(moveTo),
    );
  }
  const isMain = (action: RushProspectAction<S>) =>
    action.kind === main?.kind &&
    (action.kind !== "move" || action.stages[0]?.key === main.stages[0]?.key);
  return { main, more: rows.filter((action) => !isMain(action)) };
}
