import { replyPreviewText } from "./reply-preview";
import type { MentionRolePick } from "@repo/validation";
import type { ChatMessage } from "./types";

import { composerCardKey, type ComposerCard } from "./composer-card";

/**
 * What waits above a composer's field in the new chat, on web and on the
 * phone alike (#6990), so the two can't drift: a message being replied to,
 * one of the member's own being edited, one waiting to be forwarded
 * here (#6524, #7028), or posted minutes waiting to be sent here as a card
 * (#7285), or a Frapp Intelligence answer waiting to be posted for everyone
 * here (#7370). Only one waits at a time.
 */
/**
 * How a reply draws who it answers (#8205): their face (a photo, else their
 * tint) and their role's colour. The sent quote (`replyQuote` in
 * `@repo/hooks/reply-quotes`) and the composer's own both build it with
 * `replyAuthorLook`, so what waits looks like the quote it becomes. `Src` is
 * a photo's address, or the phone's bundled crest for Frapp's own post.
 */
export type ReplyAuthorLook<Src = string | number> = {
  src: Src | null;
  tint: { fill: string; text: string } | null;
  /** Their highest coloured role's colour, already contrast-checked. */
  roleColor: string | null;
};

export type ComposerTarget =
  /**
   * A reply: who wrote the message, and its one line (`replyPreviewText`).
   * `messageId` is the message itself, and the send carries it as it is:
   * a reply to a reply quotes the reply it answers (#8205). `author` is how
   * the sent reply's quote will draw them (#8205): their face and their
   * role's colour, so what waits looks like the quote it becomes.
   */
  | {
      kind: "reply";
      messageId: string;
      name: string;
      text: string;
      author?: ReplyAuthorLook | null;
    }
  /** An edit: the message's words as they stand, tokens and all. */
  | {
      kind: "edit";
      messageId: string;
      text: string;
      /**
       * Whom it reached (`ChatMessage.mentions`) and the roles it saved
       * (`role_picks`), so its edit starts from its picks (#8371).
       */
      mentioned?: readonly string[];
      rolePicks?: readonly MentionRolePick[];
    }
  /**
   * A message waiting to be forwarded here: who wrote it, where they can be
   * named, and its one line (`forwardTargetLine`).
   */
  | { kind: "forward"; messageId: string; name: string | null; text: string }
  /**
   * A Frapp Intelligence answer drawn here for its asker alone, waiting to
   * be posted for everyone here (#7370): its turn in the Ask conversation,
   * the question, and the answer's one line. What not everyone here can
   * open is the post's to say (`useAskPostStage`), not the quote's.
   */
  | { kind: "ask"; turnId: string; question: string; text: string }
  /**
   * A card waiting inside the box until Send (#8187): a poll, task, event
   * or GIF the plus made, or a task, event or document sent here from its
   * own menu. Drawn inside the box, over the words, never as a strip above.
   */
  | { kind: "card"; card: ComposerCard };

/**
 * What waits, as one key: one starting to wait, or the one waiting changing,
 * is a new key, so a shell can tell a send's answer is still about what waits.
 * Empty with nothing waiting.
 */
export function composerTargetKey(target: ComposerTarget | null): string {
  if (!target) return "";
  switch (target.kind) {
    case "ask":
      return `ask:${target.turnId}`;
    case "card":
      return `card:${composerCardKey(target.card)}`;
    default:
      return `${target.kind}:${target.messageId}`;
  }
}

/**
 * Whether an edit would change nothing: the words as shown when it opened,
 * trimmed, against the words now. Saving one just closes the edit, as
 * today's phone and web do, rather than writing an unchanged row.
 */
export function editUnchanged(opened: string, now: string): boolean {
  return opened.trim() === now.trim();
}

/**
 * A reply's author look from what a row draws its author with (a row kit's
 * `authorOf`): the face and the role's colour, nothing else.
 */
export function replyAuthorLook<Src>(author: {
  src: Src | null;
  tint: { fill: string; text: string } | null;
  roleColor?: string | null;
}): ReplyAuthorLook<Src> {
  return {
    src: author.src,
    tint: author.tint,
    roleColor: author.roleColor ?? null,
  };
}

/**
 * The reply a member starts from `message`, on both apps: the message
 * itself, as it is, so a reply to a reply quotes the reply it answers
 * (Paul, 2026-12-17, #8205), with its author's name and look and its one
 * line.
 */
export function replyTarget(
  message: ChatMessage,
  name: string,
  author: Parameters<typeof replyAuthorLook<string | number>>[0],
): Extract<ComposerTarget, { kind: "reply" }> {
  return {
    kind: "reply",
    messageId: message.id,
    name,
    text: replyPreviewText(message),
    author: replyAuthorLook(author),
  };
}

/** The edit of `message`, with what it reached, so the edit starts from its picks. */
export function editTargetFor(
  message: Pick<ChatMessage, "id" | "content" | "mentions" | "role_picks">,
): Extract<ComposerTarget, { kind: "edit" }> {
  return {
    kind: "edit",
    messageId: message.id,
    text: message.content,
    ...(message.mentions?.length ? { mentioned: message.mentions } : {}),
    ...(message.role_picks?.length ? { rolePicks: message.role_picks } : {}),
  };
}

/**
 * Whether the message being replied to or edited was deleted underneath it,
 * so what waits goes with it. A forward stays: its Send says why it can't go.
 */
export function targetDeleted(
  target: ComposerTarget | null,
  messages: readonly Pick<ChatMessage, "id" | "is_deleted">[],
): boolean {
  return (
    (target?.kind === "reply" || target?.kind === "edit") &&
    messages.some(({ id, is_deleted }) => id === target.messageId && is_deleted)
  );
}
