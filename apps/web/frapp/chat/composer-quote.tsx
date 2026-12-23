"use client";

import type { ComposerQuote as Quote } from "@repo/chat-core/composer-quote";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_GLYPH } from "../ui/composer-glyphs";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";

const RemoveGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.remove];

/**
 * The message being replied to, changed or forwarded, or the answer being
 * posted, inside the composer's box over the words (Paul, 2026-12-22, #8755;
 * after Telegram's, X's and Luma's), the phone's `ComposerQuote` on web. Its
 * fill is the sent quote's own (#8205), and its remove stands over Send.
 * What it reads is `composerQuote`'s.
 */
export function ComposerQuote({
  quote,
  notes,
  waits,
  onRemove,
}: {
  quote: Quote;
  /** Under an answer waiting to be posted: who will see what. */
  notes: readonly string[];
  /** Its own send is out, so its remove waits. */
  waits: boolean;
  onRemove: () => void;
}) {
  const { author } = quote;
  return (
    <div
      data-part="quote"
      className="fr:flex fr:items-center fr:gap-2 fr:rounded-group fr:bg-reply-fill fr:pl-composer-quote-x"
    >
      <div className="fr:min-w-0 fr:flex-1 fr:py-composer-quote-y fr:text-meta">
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-reply-gap fr:text-text-muted">
          <span className="fr:shrink-0">{quote.lead}</span>
          {author && quote.name !== null ? (
            <Face
              size="tiny"
              name={quote.name}
              src={typeof author.src === "string" ? author.src : null}
              tint={author.tint}
            />
          ) : null}
          {quote.name !== null ? (
            <span
              className="fr:min-w-0 fr:truncate fr:font-semibold fr:text-text"
              style={
                author?.roleColor ? { color: author.roleColor } : undefined
              }
            >
              <EmojiText text={quote.name} />
            </span>
          ) : null}
        </p>
        {quote.line !== null ? (
          <p className="fr:m-0 fr:truncate fr:text-text-muted">
            <EmojiText text={quote.line} />
          </p>
        ) : null}
        {notes.map((note) => (
          <p key={note} className="fr:m-0 fr:mt-1 fr:text-text">
            {note}
          </p>
        ))}
      </div>
      <IconButton
        label={quote.remove}
        // Fixed wording (`composerQuote`), so each kind is recorded as itself.
        track={quote.remove}
        // Send is right under it.
        wordSide="top"
        aria-disabled={waits || undefined}
        onClick={onRemove}
      >
        <RemoveGlyph aria-hidden="true" />
      </IconButton>
    </div>
  );
}
