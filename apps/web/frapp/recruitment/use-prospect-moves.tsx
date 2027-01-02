"use client";

import type { ReactNode } from "react";
import {
  RUSH_MOVE_WORDS,
  useRushMoveRequest,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { ClosedReasonDialog } from "./dialogs";
import { failed } from "./failed";

/** Moves a prospect to a stage, and the question a move to Closed asks. */
export function useProspectMoves(): {
  move: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
  question: ReactNode;
} {
  const mover = useRushMoveRequest<RushStage>({
    onError: (candidate, error) =>
      failed(RUSH_MOVE_WORDS.failed(candidate.display_name))(error),
  });
  const { asking } = mover;
  return {
    move: mover.request,
    question: (
      <ClosedReasonDialog
        // A new question opens on no answer.
        key={
          asking ? `${asking.candidate.id}:${asking.stages[0]?.key}` : "none"
        }
        asking={asking}
        onCancel={mover.cancel}
        onConfirm={mover.confirm}
      />
    ),
  };
}
