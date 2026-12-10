import {
  hiddenForwardedText,
  hiddenQuoteText,
  withForwardedMasked,
  type BlockState,
} from "@repo/chat-core/blocks";
import {
  flattenMessageMarkdown,
  replyPreviewText,
} from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { isDirectChannel } from "@repo/validation";
import { resolveAuthorLabel } from "./display-names";

/**
 * What a chat row says around its words that depends on the viewer's
 * block list, one rule for the new look's web and phone rows (#7590), as
 * today's rows read them.
 */

type NameFor = (userId: string) => string | null;

/** A reply's quote: who wrote the message it answers, and its words. */
export type ReplyQuote = { name: string; text: string };

/**
 * A reply's quote of the message it answers: who wrote it, and its words as
 * the block list leaves them (`hiddenQuoteText`; a forwarded copy inside it
 * is masked as its own card is, `withForwardedMasked`), so a quote never
 * shows what the original's row hides.
 */
export function replyQuote(
  parent: ChatMessage,
  nameFor: NameFor,
  blockState: BlockState,
  viewerId: string | null,
): ReplyQuote {
  return {
    name: resolveAuthorLabel(parent, nameFor, null),
    text:
      hiddenQuoteText(parent, blockState, viewerId) ??
      replyPreviewText(withForwardedMasked(parent, blockState, viewerId)),
  };
}

/** What a forwarded copy's card names beyond the copy itself (#4864). */
export type ForwardedFacts = {
  /**
   * The placeholder for a copy the viewer's block list hides
   * (`hiddenForwardedText`): nothing its author wrote is drawn.
   */
  hidden: string | null;
  /** Who wrote the original, as the roster names them. */
  author: string;
  /**
   * The channel it came from, only where the viewer's own channel list
   * holds it and it isn't a direct conversation, so a private channel's
   * name never reaches someone outside it.
   */
  channel: string | null;
};

/** A forwarded copy's facts, or `null` for a message that isn't one. */
export function forwardedFacts(
  message: ChatMessage,
  input: {
    nameFor: NameFor;
    blockState: BlockState;
    viewerId: string | null;
    /** The viewer's channel list (`useChannels().data`), as read. */
    channels: unknown;
  },
): ForwardedFacts | null {
  const copy = message.forwarded_from;
  if (!copy) return null;
  return {
    hidden: hiddenForwardedText(
      copy,
      message,
      input.blockState,
      input.viewerId,
    ),
    author: resolveAuthorLabel(copy, input.nameFor, input.viewerId),
    channel: sourceChannelName(input.channels, copy.channel_id),
  };
}

function sourceChannelName(channels: unknown, id: string | null) {
  if (!id || !Array.isArray(channels)) return null;
  const found = (channels as unknown[]).find(
    (row): row is { id: string; name?: unknown; type?: unknown } =>
      typeof row === "object" &&
      row !== null &&
      (row as { id?: unknown }).id === id,
  );
  if (!found || typeof found.name !== "string" || !found.name) return null;
  const type = typeof found.type === "string" ? found.type : "";
  return isDirectChannel({ type }) ? null : found.name;
}

/** A title's longest run: a header shows one line, and it names buttons. */
const THREAD_TITLE_MAX = 80;

/**
 * A thread's title: the first line of the message that started it (Paul,
 * 2026-12-10: "the thread should have a title"; he picked the automatic one
 * over a name someone types). Today's phone thread already names itself by
 * its parent's words (#4297, `threadHeaderLines`, which the cutover deletes);
 * this is that rule for the new look on both apps, cut to the first line.
 *
 * The words are a quote's (`replyPreviewText`), so a photo alone reads
 * "Attachment" and a forward its copy's words. The body is flattened whole
 * before its first line is taken: a code block or bold that runs over a
 * line break would otherwise leave its marks in the title. Where the first
 * line isn't how the quote starts (a record mention reads "a task" there),
 * the quote stands. Cut at 80 characters: the header draws one line, and its
 * Close and More buttons are named by it.
 *
 * `null` when there is nothing to title it by, and the header keeps the
 * word "Thread": the message hasn't loaded, was deleted, or the viewer's
 * block list hides it, so a title never shows what the row under it won't.
 */
export function threadTitle(
  root: ChatMessage | null | undefined,
  blockState: BlockState,
  viewerId: string | null,
): string | null {
  if (!root || root.is_deleted) return null;
  if (hiddenQuoteText(root, blockState, viewerId) !== null) return null;
  const shown = withForwardedMasked(root, blockState, viewerId);
  const quote = replyPreviewText(shown);
  const firstLine =
    flattenMessageMarkdown(shown.content ?? "")
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .find((line) => line !== "") ?? "";
  const title =
    firstLine !== "" && quote.startsWith(firstLine) ? firstLine : quote;
  return title.length > THREAD_TITLE_MAX
    ? `${title.slice(0, THREAD_TITLE_MAX - 1).trimEnd()}…`
    : title;
}
