import { useState } from "react";
import {
  rushMovableStages,
  rushStanding,
  type RushStageView,
} from "./rush-pipeline";
import {
  useMoveRushStage,
  type RushManualClosedReason,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";

/**
 * Moving a prospect between stages (`rush:add`), shared by web's legacy
 * board and the new tree's (#7360), so a drag, a card's Move to and the
 * prospect's stage picker all ask the same question and send the same move.
 * Each app draws its own question; this holds what it asks and what it sends.
 *
 * A Closed stage needs one of the four reasons a member picks by hand
 * (`spec/behavior/rush.md` § Stages), so a move there asks first, the way
 * Pipedrive and HubSpot ask why a deal was lost before it leaves the board.
 * Cancelling leaves the prospect where they were: nothing is sent until a
 * reason is picked. When the move could land in more than one Closed stage,
 * the same question asks which. The board moves the card at once and puts it
 * back if the server refuses (`useMoveRushStage`).
 */

/** A move to Closed waiting on its answer. */
export type RushMoveAsking<S extends RushStageView = RushStageView> = {
  candidate: RushPipelineCandidate;
  /** The Closed stages the prospect could land in: one, or a pick. */
  stages: S[];
};

export function useRushMoveRequest<S extends RushStageView>({
  onError,
}: {
  /** Says a refused move, in the app's own way. */
  onError: (candidate: RushPipelineCandidate, error: unknown) => void;
}) {
  const move = useMoveRushStage();
  const [asking, setAsking] = useState<RushMoveAsking<S> | null>(null);

  function send(
    candidate: RushPipelineCandidate,
    stage: string,
    closedReason?: RushManualClosedReason,
  ) {
    move.mutate(
      { candidateId: candidate.id, stage, closedReason },
      { onError: (error) => onError(candidate, error) },
    );
  }

  /**
   * Move `candidate` into one of `stages`: one stage for a column or a pick,
   * several Closed stages for a drop that could land in any. Moving to where
   * they already are does nothing.
   */
  function request(candidate: RushPipelineCandidate, stages: readonly S[]) {
    const choices = rushMoveTargets(candidate, stages);
    const first = choices[0];
    if (!first) return;
    if (first.category === "closed") {
      setAsking({ candidate, stages: choices });
      return;
    }
    send(candidate, first.key);
  }

  return {
    request,
    asking,
    cancel: () => setAsking(null),
    confirm: (stage: string, reason: RushManualClosedReason) => {
      if (asking) send(asking.candidate, stage, reason);
      setAsking(null);
    },
  };
}

/**
 * The stages a prospect's Move to offers: every visible stage but their own,
 * in board order. A Closed stage asks for a reason when picked.
 */
export function rushMoveTargets<S extends RushStageView>(
  candidate: Pick<RushPipelineCandidate, "stage">,
  movable: readonly S[],
): S[] {
  return movable.filter((stage) => stage.key !== candidate.stage);
}

/**
 * What a card's or a row's Move to offers. A mark's own place hides a
 * stage, so someone given a bid can only be closed from here, and someone
 * who joined goes nowhere; the page's Stage row still changes theirs.
 */
export function rushCardMoves<S extends RushStageView>(
  candidate: Pick<RushPipelineCandidate, "stage" | "bid_state">,
  stages: readonly S[],
): S[] {
  const standing = rushStanding(candidate, stages);
  if (standing === "joined") return [];
  const targets = rushMoveTargets(candidate, rushMovableStages(stages));
  return standing === "given"
    ? targets.filter((stage) => stage.category === "closed")
    : targets;
}

/** The closed-reason question's words, on both web boards (the phone's come with 3G8). */
export const RUSH_MOVE_WORDS = {
  moveTo: "Move to",
  stage: "Stage",
  reason: "Reason",
  pickStage: "Pick a stage",
  pickReason: "Pick a reason",
  pickStageFirst: "Pick a stage first",
  pickReasonFirst: "Pick a reason first",
  question: (name: string | null) =>
    name ? `Why is ${name} closed?` : "Why is this prospect closed?",
  /** The commit: "Move to Withdrew", or "Close prospect". */
  commit: (stageLabel: string | undefined) =>
    stageLabel && stageLabel !== "Closed"
      ? `Move to ${stageLabel}`
      : "Close prospect",
  failed: (name: string) => `Couldn't move ${name}`,
} as const;
