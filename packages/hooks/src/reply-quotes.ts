import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  hiddenQuoteText,
  withForwardedMasked,
  type BlockState,
} from "@repo/chat-core/blocks";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import type { MemberAvatarTint } from "./member-avatar-color";

/**
 * A reply's quote of the message it answers, one rule and one store for web's
 * and the phone's rows (#8205). Until 2026-12-17 each app worked its quote
 * out its own way (web threaded the parent through the timeline as a prop,
 * the phone kept a store), and the two drew it in different places.
 */

/** Who wrote the message a reply answers, as its quote draws them. */
export type ReplyQuoteAuthor<Src = string> = {
  name: string;
  src: Src | null;
  tint: MemberAvatarTint | null;
  /** Their highest coloured role's colour, already contrast-checked. */
  roleColor: string | null;
};

export type ReplyQuote<Src = string> = {
  /**
   * Who wrote it: `null` when nobody can be named, because the message is
   * further back than what is loaded or the viewer's block list hides it.
   */
  author: ReplyQuoteAuthor<Src> | null;
  /** The words: the message's own, or a placeholder about it. */
  text: string;
  /** `text` is a placeholder (deleted, hidden, earlier), drawn quiet. */
  quiet: boolean;
  /**
   * A press goes to the message: one that is loaded and drawn, or one
   * further back, which the jump reads back for (`useMessageJump`). Never a
   * deleted one (nothing to read) or one the block list hides.
   */
  opens: boolean;
};

/** A quote of a message further back than what is loaded. */
const EARLIER: ReplyQuote<never> = {
  author: null,
  text: MESSAGE_WORDS.earlierMessage,
  quiet: true,
  opens: true,
};

/** A row kit's `authorOf`: what a row draws its author with. */
type AuthorOf<Src> = (
  message: ChatMessage,
) => Omit<ReplyQuoteAuthor<Src>, "roleColor"> & { roleColor?: string | null };

/**
 * The quote of `parent`, or of a message that isn't loaded when it's
 * `null`. Words the viewer's block list hides never reach it
 * (`hiddenQuoteText`; a forwarded copy inside is masked as its own card is,
 * `withForwardedMasked`), and neither does who wrote them. A deleted parent
 * is named and says so (`replyPreviewText`), since the reply is still real
 * and still answers someone.
 */
export function replyQuote<Src>(
  parent: ChatMessage | null,
  input: {
    authorOf: AuthorOf<Src>;
    blockState: BlockState;
    viewerId: string | null;
  },
): ReplyQuote<Src> {
  if (!parent) return EARLIER;
  const hidden = hiddenQuoteText(parent, input.blockState, input.viewerId);
  if (hidden !== null) {
    return { author: null, text: hidden, quiet: true, opens: false };
  }
  const { name, src, tint, roleColor } = input.authorOf(parent);
  return {
    author: { name, src, tint, roleColor: roleColor ?? null },
    text: replyPreviewText(
      withForwardedMasked(parent, input.blockState, input.viewerId),
    ),
    quiet: !!parent.is_deleted,
    opens: !parent.is_deleted,
  };
}

function sameQuote<Src>(a: ReplyQuote<Src>, b: ReplyQuote<Src>): boolean {
  if (a.text !== b.text || a.quiet !== b.quiet || a.opens !== b.opens) {
    return false;
  }
  if (!a.author || !b.author) return a.author === b.author;
  return (
    a.author.name === b.author.name &&
    a.author.src === b.author.src &&
    a.author.roleColor === b.author.roleColor &&
    a.author.tint?.fill === b.author.tint?.fill &&
    a.author.tint?.text === b.author.tint?.text
  );
}

/** Where each row of one conversation reads the quote of what it answers. */
export type ReplyQuotes<Src = string> = {
  get: (messageId: string) => ReplyQuote<Src>;
  subscribe: (onChange: () => void) => () => void;
};

/**
 * The quotes of one conversation's replies, held in a store each row reads
 * for its own parent (`useReplyQuote`), so a new message re-renders only the
 * rows whose quote it changed, never the whole list. A quote whose facts
 * haven't changed is the same object, so a row's read holds still.
 *
 * `authorOf` is the row kit's (`chatRowPeople`), so a quote names and
 * colours its author as that author's own row does.
 */
export function useReplyQuotes<Src>(input: {
  messages: readonly ChatMessage[];
  blockState: BlockState;
  viewerId: string | null;
  authorOf: AuthorOf<Src>;
}): ReplyQuotes<Src> {
  const { messages, blockState, viewerId, authorOf } = input;
  const latest = useRef({ messages, blockState, viewerId, authorOf });
  const store = useRef<{
    byId: Map<string, ChatMessage> | null;
    held: Map<string, ReplyQuote<Src>>;
    listeners: Set<() => void>;
  }>({ byId: null, held: new Map(), listeners: new Set() });
  useLayoutEffect(() => {
    latest.current = { messages, blockState, viewerId, authorOf };
    store.current.byId = null;
    for (const listener of store.current.listeners) listener();
  }, [messages, blockState, viewerId, authorOf]);
  return useMemo<ReplyQuotes<Src>>(
    () => ({
      get: (messageId) => {
        const now = latest.current;
        const box = store.current;
        box.byId ??= new Map(now.messages.map((row) => [row.id, row]));
        const next = replyQuote(box.byId.get(messageId) ?? null, now);
        const held = box.held.get(messageId);
        if (held && sameQuote(held, next)) return held;
        box.held.set(messageId, next);
        return next;
      },
      subscribe: (onChange) => {
        store.current.listeners.add(onChange);
        return () => store.current.listeners.delete(onChange);
      },
    }),
    [],
  );
}

const NO_QUOTES = () => () => undefined;

/**
 * The quote over one row: of `parentId`, the message it answers, or `null`
 * for a row that answers nothing, or where the list holds no quotes (a
 * thread's replies).
 */
export function useReplyQuote<Src>(
  quotes: ReplyQuotes<Src> | null | undefined,
  parentId: string | null | undefined,
): ReplyQuote<Src> | null {
  const read = () => (quotes && parentId ? quotes.get(parentId) : null);
  // The same read on the server: web's rows render there first.
  return useSyncExternalStore(quotes?.subscribe ?? NO_QUOTES, read, read);
}
