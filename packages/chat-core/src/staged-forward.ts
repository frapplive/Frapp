import type { ForwardTarget } from "./forward";
import { stagedFor } from "./staged";

/**
 * A forward on its way to the conversation it was picked for (#6524,
 * `spec/behavior/chat/README.md` § Forward), on web and the phone (#7028).
 */
export const {
  stage: stageForward,
  take: takeStagedForward,
  receive: receiveStagedForward,
} = stagedFor<ForwardTarget>();
