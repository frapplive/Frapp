/**
 * The rules behind today's rows that the new look's message menu gained in
 * #7590 (Flag, Mention, the GIF star, and Time out, Mute and Block on the
 * sender), worked out once for web's menu and the phone's sheet. Each app
 * draws them its own way; what is offered, to whom, and with which words is
 * decided here.
 */
import type { ChatMessageFlag } from "@repo/validation";
import { UNNAMED_MEMBER } from "./block-copy";
import {
  isBlockableSender,
  withForwardedMasked,
  type BlockState,
} from "./blocks";
import { messageFlagOptions } from "./flags";
import { messageGifToFavorite } from "./message-actions";
import type { ChatMessage, MessageGif } from "./types";

/** One line of Flag's choices, in order, for each app to draw. */
export type FlagChoice =
  | { kind: "flag"; flag: ChatMessageFlag; label: string; checked: boolean }
  | { kind: "remove" }
  | "separator";

/**
 * Flag's choices (#3921): Important first, the flag the message has ticked,
 * then Remove flag under a line while it has one. In the audit log only
 * Remove flag (`messageFlagOptions`). Picking the ticked flag again takes it
 * off, as today's menus do ({@link flagPicked}).
 */
export function flagChoices(
  current: ChatMessageFlag | null,
  inAuditLog: boolean,
): FlagChoice[] {
  const choices: FlagChoice[] = messageFlagOptions(inAuditLog).map(
    ({ flag, label }) => ({
      kind: "flag",
      flag,
      label,
      checked: current === flag,
    }),
  );
  if (current) {
    if (choices.length > 0) choices.push("separator");
    choices.push({ kind: "remove" });
  }
  return choices;
}

/** The flag a choice writes: the one picked, or `null` to take it off. */
export function flagPicked(
  current: ChatMessageFlag | null,
  choice: Exclude<FlagChoice, "separator">,
): ChatMessageFlag | null {
  if (choice.kind === "remove") return null;
  return current === choice.flag ? null : choice.flag;
}

/**
 * Whether Mention is offered: someone else's message from a member who can
 * be pinged (not Frapp's own posts, not an imported row nobody linked),
 * whose name the roster knows, where the viewer may write. As today's phone
 * gates it.
 */
export function canMentionSender(
  message: Pick<ChatMessage, "sender_id">,
  viewerId: string | null,
  senderName: string | null,
  canWrite: boolean,
): boolean {
  return (
    canWrite &&
    !!senderName &&
    !!message.sender_id &&
    message.sender_id !== viewerId &&
    isBlockableSender(message.sender_id)
  );
}

/**
 * The GIF the star keeps from a message (#5772): its own, or a forward's
 * the viewer may see, where GIFs are set up and it comes from the provider
 * the server uses now (which Favorites could send). `null`: no row.
 */
export function starrableGif(
  message: ChatMessage,
  blockState: BlockState,
  viewerId: string | null,
  gifs: { available: boolean; provider: string },
): MessageGif | null {
  if (!gifs.available) return null;
  const gif = messageGifToFavorite(
    withForwardedMasked(message, blockState, viewerId),
  );
  return gif && gif.provider === gifs.provider.toLowerCase() ? gif : null;
}

/** What a toast says when the star's write is refused, then the reason. */
export const GIF_FAVORITE_FAILED = {
  add: "Couldn't add to favorites",
  remove: "Couldn't remove from favorites",
} as const;

/**
 * Who Time out, Mute and Block are about: the sender, by `users.id`, named as
 * the roster names them or "this member", and whether the roster lists them
 * (Block's question says they stay in the directory only then,
 * `blockConfirmBody`). `null` where there is no sender.
 */
export function senderTarget(
  message: Pick<ChatMessage, "sender_id">,
  senderName: string | null,
  isMember: (userId: string) => boolean | null,
): { userId: string; name: string; inDirectory: boolean } | null {
  const userId = message.sender_id;
  if (!userId) return null;
  return {
    userId,
    name: senderName ?? UNNAMED_MEMBER,
    inDirectory: isMember(userId) === true,
  };
}
