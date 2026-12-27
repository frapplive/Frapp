import { rushMovableStages, type RushStageView } from "./rush-pipeline";

/**
 * Closing a prospect and opening them again (R14Prospect), for web's
 * prospect pane and the phone's prospect screen: where each goes.
 */

/** The stages Close prospect asks between: every visible Closed one. */
export function rushClosedStages<S extends RushStageView>(
  stages: readonly S[],
): S[] {
  return rushMovableStages(stages).filter(
    (stage) => stage.category === "closed",
  );
}
