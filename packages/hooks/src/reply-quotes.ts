import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  hiddenQuoteText,
  withForwardedMasked,
  type BlockState,
} from "@repo/chat-core/blocks";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import {
  replyAuthorLook,
  type ReplyAuthorLook,
} from "@repo/chat-core/composer-target";

/**
 * A reply's quote of the message it answers, one rule and one store for web's
 * and the phone's rows (#8205). Until 2026-12-17 each app worked its quote
 * out its own way (web threaded the parent through the timeline as a prop,
 * the phone kept a store), and the two drew it in different places.
 */

/** Who wrote the message a reply answers, as its quote draws them. */
export type ReplyQuoteAuthor<Src = string> = ReplyAuthorLook<Src> & {
  name: string;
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
  const author = input.authorOf(parent);
  return {
    author: { name: author.name, ...replyAuthorLook(author) },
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
  const [store] = useState(() => new QuoteStore<Src>(input));
  // A row that mounts in this render (a page's first rows, an older page
  // with a reply and what it answers) reads this render's list, not the
  // last one's, so it never draws "Earlier message" for a frame. Rows
  // already drawn hear of the change before the paint.
  store.sync({ messages, blockState, viewerId, authorOf });
  useLayoutEffect(() => {
    store.notify();
  }, [store, messages, blockState, viewerId, authorOf]);
  return store.quotes;
}

type QuoteInput<Src> = Parameters<typeof useReplyQuotes<Src>>[0];

/** `useReplyQuotes`' store: the list it reads, and each parent's quote. */
class QuoteStore<Src> {
  private input: QuoteInput<Src>;
  private byId: Map<string, ChatMessage> | null = null;
  private readonly held = new Map<string, ReplyQuote<Src>>();
  private readonly listeners = new Set<() => void>();

  constructor(input: QuoteInput<Src>) {
    this.input = input;
  }

  sync(input: QuoteInput<Src>) {
    const now = this.input;
    if (
      now.messages === input.messages &&
      now.blockState === input.blockState &&
      now.viewerId === input.viewerId &&
      now.authorOf === input.authorOf
    ) {
      return;
    }
    this.input = input;
    this.byId = null;
  }

  notify() {
    for (const listener of this.listeners) listener();
  }

  readonly quotes: ReplyQuotes<Src> = {
    get: (messageId) => {
      this.byId ??= new Map(this.input.messages.map((row) => [row.id, row]));
      const next = replyQuote(this.byId.get(messageId) ?? null, this.input);
      const held = this.held.get(messageId);
      if (held && sameQuote(held, next)) return held;
      this.held.set(messageId, next);
      return next;
    },
    subscribe: (onChange) => {
      this.listeners.add(onChange);
      return () => this.listeners.delete(onChange);
    },
  };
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
