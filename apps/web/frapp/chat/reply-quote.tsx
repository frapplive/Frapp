"use client";

import type { ReplyQuote as Quote } from "@repo/hooks/reply-quotes";
import { replyElbow } from "@repo/theme/tokens";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { FOCUS_CLASS } from "@repo/ui/web/focus";

/**
 * A reply's quote of the message it answers (#8205; Paul's pick on
 * 2026-12-17, after Discord's and Frapp's own before the new look), the
 * phone's `reply-quote.tsx` drawn on web. One line over the reply: the
 * original author's tiny face, their name in their role's colour, and the
 * words. Its sizes are `replyAnatomy`'s; its facts are `replyQuote`'s
 * (`@repo/hooks/reply-quotes`), so both apps say the same thing in every
 * state (`REPLY_QUOTE_STATES`).
 *
 * In Cozy and Compact the quote sits over the whole row, with a line from the
 * row's face (Compact: from the words' edge) up into it, so it reads as this
 * message's and never as a stray line under the one above (`ReplyLine`). In
 * Bubbles there is no face at a run's top to draw from, so the quote is a
 * faint bubble of its own over the reply's, on the speaker's side
 * (`ReplyBubble`).
 *
 * A press goes to the original and lights it (`kit.jumpTo`), reading back
 * through history for one further back. A deleted original, and one the
 * viewer's block list hides, are words only.
 */

/** The quote's face, name and words, as a control where a press opens it. */
function QuoteWords({
  quote,
  onOpen,
  className,
}: {
  quote: Quote;
  onOpen?: () => void;
  className?: string;
}) {
  const { author } = quote;
  const words = (
    <>
      {author ? (
        <>
          <Face
            size="tiny"
            name={author.name}
            src={author.src}
            tint={author.tint}
          />
          <span
            data-slot="quote-name"
            className="fr:max-w-1/2 fr:shrink-0 fr:truncate fr:font-semibold fr:text-text"
            style={author.roleColor ? { color: author.roleColor } : undefined}
          >
            <EmojiText text={author.name} />
          </span>
        </>
      ) : null}
      <span
        data-slot="quote-words"
        className={cn(
          "fr:min-w-0 fr:truncate",
          // An italic's last letter leans past its box; room so the
          // clip doesn't cut it.
          quote.quiet && "fr:pr-0_5 fr:text-text-faint fr:italic",
        )}
      >
        <EmojiText text={quote.text} />
      </span>
    </>
  );
  const wordsClass = cn(
    "fr:flex fr:min-w-0 fr:max-w-full fr:items-center fr:gap-reply-gap fr:text-meta fr:text-text-muted",
    className,
  );
  if (!onOpen || !quote.opens) {
    return (
      <div data-slot="reply-quote-words" className={wordsClass}>
        {words}
      </div>
    );
  }
  return (
    <button
      type="button"
      data-slot="reply-quote-words"
      aria-label={`${MESSAGE_WORDS.replyingTo(author?.name ?? null, quote.text)}. ${MESSAGE_WORDS.goToOriginal}`}
      onClick={onOpen}
      className={cn(
        wordsClass,
        "fr:cursor-pointer fr:text-left fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      {words}
    </button>
  );
}

/**
 * Cozy's and Compact's quote, over the row: `from` is the x the line drops
 * from (the face's centre, or the words' edge in Compact) and `to` the x the
 * quote starts at, both from the row's content (`replyElbow`).
 */
export function ReplyLine({
  quote,
  from,
  to,
  onOpen,
}: {
  quote: Quote;
  from: number;
  to: number;
  onOpen?: () => void;
}) {
  const elbow = replyElbow(from, to);
  return (
    <div
      data-slot="reply-quote"
      className="fr:relative fr:mb-reply-below fr:flex fr:h-reply-line fr:min-w-0 fr:items-center"
      style={{ paddingLeft: to }}
    >
      <span
        aria-hidden="true"
        data-slot="reply-line"
        className="fr:absolute fr:rounded-tl-mark fr:border-t-2 fr:border-l-2 fr:border-reply-line"
        style={{
          left: elbow.left,
          top: elbow.top,
          width: elbow.width,
          height: elbow.height,
        }}
      />
      <QuoteWords
        quote={quote}
        onOpen={onOpen}
        className="fr:bg-transparent fr:p-0"
      />
    </div>
  );
}

/** Bubbles' quote: a faint bubble of its own over the reply's, on its side. */
export function ReplyBubble({
  quote,
  onOpen,
}: {
  quote: Quote;
  onOpen?: () => void;
}) {
  return (
    <div data-slot="reply-quote" className="fr:mb-reply-below fr:max-w-full">
      <QuoteWords
        quote={quote}
        onOpen={onOpen}
        className="fr:rounded-group fr:border fr:border-line fr:bg-reply-fill fr:px-reply-bubble-x fr:py-reply-bubble-y"
      />
    </div>
  );
}
