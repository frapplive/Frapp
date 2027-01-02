import type { ComposerCard } from "./composer-card";
import { stagedFor } from "./staged";

/**
 * A card on its way to the conversation it was sent to (#8187): Send in chat
 * on a task, event or document.
 */
export const {
  stage: stageCard,
  take: takeStagedCard,
  receive: receiveStagedCard,
} = stagedFor<ComposerCard>();
