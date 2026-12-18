/**
 * A card on its way to the conversation it was sent to (#8187): Send in
 * chat on a task, event or document asks only where, as Forward does
 * (#6524), and the conversation picked opens with the card waiting in its
 * box. This holds the card for the moment between the picker and that
 * conversation.
 *
 * One at a time, in memory, never written to the device. The conversation
 * that opens takes it, once. Any other conversation opening lets it go, so
 * a card whose conversation never opened can't turn up later in a box the
 * member didn't pick: nothing is sent without Send there.
 */

import type { ComposerCard } from "./composer-card";

let staged: { channelId: string; card: ComposerCard } | null = null;

/** Holds `card` for the conversation about to open. */
export function stageCard(channelId: string, card: ComposerCard): void {
  staged = { channelId, card };
}

/**
 * The card waiting for `channelId`, handed over once; `null` when none is.
 * A card staged for another conversation is dropped.
 */
export function takeStagedCard(channelId: string): ComposerCard | null {
  const waiting = staged;
  staged = null;
  return waiting?.channelId === channelId ? waiting.card : null;
}
