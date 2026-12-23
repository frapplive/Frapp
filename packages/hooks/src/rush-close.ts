import { sortRushStages } from "@repo/validation";
import {
  rushMovableStages,
  rushStageLabel,
  rushStanding,
  type RushStageView,
} from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * Closing a prospect and opening them again (R14Prospect), for web's
 * prospect pane and the phone's prospect screen: where each goes, and the
 * strip a closed prospect wears.
 */

/** The stages Close prospect asks between: every visible Closed one. */
export function rushClosedStages<S extends RushStageView>(
  stages: readonly S[],
): S[] {
  return rushMovableStages(stages).filter(
    (stage) => stage.category === "closed",
  );
}

/**
 * The first working stage, where Reopen puts a closed prospect back: no read
 * says which stage they left (#7476).
 */
export function rushReopenStage<S extends RushStageView>(
  stages: readonly S[],
): S | null {
  return (
    sortRushStages(
      rushMovableStages(stages).filter((stage) => stage.category !== "closed"),
    )[0] ?? null
  );
}

/** The strip under a closed prospect's name: its symbol, its word and line. */
export type RushClosedStrip = {
  status: "excused";
  /** The stage's own name, on the symbol: "Closed", "Withdrew". */
  word: string;
  /** "Closed · Said no to a bid", as the Stage row says it. */
  lead: string;
};

/** `null` for a prospect who isn't closed. */
export function rushClosedStrip(
  candidate: Pick<
    RushPipelineCandidate,
    "stage" | "closed_reason" | "bid_state"
  >,
  stages: readonly RushStageView[],
): RushClosedStrip | null {
  if (rushStanding(candidate, stages) !== "closed") return null;
  const stage = stages.find((each) => each.key === candidate.stage);
  return {
    status: "excused",
    word: stage?.label ?? "",
    lead: rushStageLabel(stages, candidate),
  };
}
