/**
 * The copy a forward carries (#4864, `spec/behavior/chat/README.md`
 * § Forward): what the server snapshots, for the picker's preview on the
 * phone and on web.
 */

import { randomClientId } from "@repo/api-sdk";
import { hiddenForwardedText, type BlockState } from "./blocks";
import { replyPreviewText } from "./reply-preview";
import type { ChatMessage, ForwardedFrom } from "./types";

/**
 * The copy a forward of `message` will carry, for the picker's preview: what
 * the server snapshots (`ChatService.forwardMessage`). A forward with no
 * comment passes its own copy on, so cards never nest; anything else is
 * copied as itself.
 */
export function forwardPreviewOf(
  message: Pick<
    ChatMessage,
    | "id"
    | "channel_id"
    | "sender_id"
    | "author_name"
    | "content"
    | "gif"
    | "attachment_count"
    | "created_at"
    | "forwarded_from"
  >,
): ForwardedFrom {
  const inner = message.forwarded_from;
  if (inner && message.content.trim().length === 0) return inner;
  return {
    message_id: message.id,
    channel_id: message.channel_id,
    sender_id: message.sender_id,
    author_name: message.author_name,
    content: message.content,
    gif: message.gif ?? null,
    attachment_count: message.attachment_count,
    created_at: message.created_at,
    deleted: false,
    sender_blocked: false,
  };
}

/** The message the picker forwards, as its preview draws it. */
export interface ForwardTarget {
  /** The original's server id, which the API forwards. */
  messageId: string;
  /** The copy the forward will carry (`forwardPreviewOf`). */
  preview: ForwardedFrom;
  /**
   * The block placeholder for a copy whose author the viewer blocked
   * (`hiddenForwardedText`), or `null` to draw it.
   */
  hidden: string | null;
}

/**
 * What a message menu hands the Forward picker for `message` (#4864), or
 * `undefined` where `messageActionsFor` says it can't be forwarded: the copy
 * it will carry, and the block placeholder when that copy is a forward's
 * whose author the viewer blocked.
 */
export function forwardTargetOf(
  message: Parameters<typeof forwardPreviewOf>[0] &
    Pick<ChatMessage, "_blockEvaluated">,
  canForward: boolean,
  blockState: BlockState,
  viewerId: string | null,
): ForwardTarget | undefined {
  if (!canForward) return undefined;
  const preview = forwardPreviewOf(message);
  return {
    messageId: message.id,
    preview,
    hidden: hiddenForwardedText(preview, message, blockState, viewerId),
  };
}

/**
 * The one line that stands for the message while it waits above the
 * composer (#6524): its words flattened as a reply's quote flattens them,
 * "GIF" or its files' count where it has no words, or the block placeholder
 * where the viewer's list hides the copy.
 */
export function forwardTargetLine(target: ForwardTarget): string {
  if (target.hidden !== null) return target.hidden;
  const { content, gif, attachment_count } = target.preview;
  return replyPreviewText({ content, gif, attachment_count });
}

/**
 * Whether the strip above the composer may name who wrote the waiting
 * message (#6524): never a copy the viewer's block list hides, and only
 * where there is someone to name. One rule for web and the phone.
 */
export function forwardTargetNamesAuthor(target: ForwardTarget): boolean {
  const { sender_id, author_name } = target.preview;
  return target.hidden === null && Boolean(sender_id || author_name);
}

/** The idempotency key a forward as written is sent under. */
export interface ForwardSendKey {
  /** The message and the note the key stands for. */
  of: string;
  key: string;
}

/**
 * The key for forwarding `messageId` with `note` (#6524): the one `held`
 * already stands for the same message and note, so Send again after a lost
 * answer finds the forward already made rather than posting a second;
 * otherwise a fresh one. The caller drops what it holds once a forward
 * lands, so the same message and note sent again is a new forward.
 */
export function forwardSendKey(
  held: ForwardSendKey | null,
  messageId: string,
  note: string,
): ForwardSendKey {
  const of = `${messageId}\u0000${note}`;
  return held?.of === of ? held : { of, key: randomClientId() };
}
