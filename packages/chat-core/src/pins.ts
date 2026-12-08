/**
 * Who pinned a message, as the pinned list names them (#7220; the API keeps
 * `pinned_by` since #7193). Decided once for web and the phone, the way
 * `messageFlagView` names a flagger (`flags.ts`).
 */
import { isVisibleMember, type BlockState } from "./blocks";
import type { ChatMessage } from "./types";

/**
 * The pinner's name for "Pinned by Name", "you" when the viewer pinned it,
 * or `null` to draw today's "Pinned November 22" with no one named: a pin
 * made before the server kept who made it, a pinner the server withheld, a
 * pinner the viewer blocked (or the block list can't vouch for yet), or one
 * the roster has no name for (`nameFor` answers `null` for a blank name).
 *
 * The pinner is checked against the viewer's own block list here because the
 * server withholds a blocked pinner only on the reads that mask: the Realtime
 * echo and the answers to a pin, an unpin or an edit carry the raw id.
 */
export function pinnedByName(
  message: Pick<ChatMessage, "is_pinned" | "pinned_by">,
  viewerId: string | null,
  blockState: Pick<BlockState, "status" | "ids" | "unblocked">,
  nameFor: (userId: string) => string | null,
): string | null {
  const by = message.pinned_by ?? null;
  if (!message.is_pinned || !by) return null;
  if (by === viewerId) return "you";
  if (!isVisibleMember(by, blockState)) return null;
  return nameFor(by);
}
