/**
 * A forward on its way to the conversation it was picked for (#6524,
 * `spec/behavior/chat/README.md` § Forward): Forward asks only where, and
 * the conversation picked opens with the message waiting above its composer.
 * This holds the message for the moment between the picker and that
 * conversation. Web's new chat uses it, and so does the phone's (#7028).
 *
 * One at a time, in memory, never written to the device. The conversation
 * that opens takes it, once. Any other conversation opening lets it go, so a
 * forward whose conversation never opened (a link that didn't load, Back)
 * can't turn up later over a composer the member didn't pick: nothing is
 * forwarded without Send in the conversation they chose.
 */

import type { ForwardTarget } from "./forward";

let staged: { channelId: string; target: ForwardTarget } | null = null;

/** Holds `target` for the conversation about to open. */
export function stageForward(channelId: string, target: ForwardTarget): void {
  staged = { channelId, target };
}

/**
 * The forward waiting for `channelId`, handed over once; `null` when none
 * is. A forward staged for another conversation is dropped.
 */
export function takeStagedForward(channelId: string): ForwardTarget | null {
  const waiting = staged;
  staged = null;
  return waiting?.channelId === channelId ? waiting.target : null;
}
