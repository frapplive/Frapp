"use client";

import {
  suggestionByline,
  suggestionLabel,
  suggestionWho,
} from "@repo/hooks/suggestions-board";
import {
  moreLabel,
  SUGGESTION_WORDS as WORDS,
  type SuggestionCard,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import type { MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { S } from "../ui/symbol";
import { FrappFace, StateSymbol, UpvoterFaces, UpvoteTile } from "./parts";

/**
 * A suggestion in the board's list: its upvote, what it asks for and whose
 * it is, then what has come of it. The marks open the row, as it does.
 */
export function SuggestionRow({
  card,
  current,
  tight,
  menu,
  onOpen,
  onUpvote,
}: {
  card: SuggestionCard;
  current: boolean;
  /** A phone's window: no faces, and one mark under the comments. */
  tight: boolean;
  menu: () => readonly MenuEntry[];
  onOpen: () => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  return (
    <Row
      lead={<UpvoteTile card={card} onUpvote={onUpvote} />}
      title={<EmojiText text={card.title} />}
      wrap={tight}
      // The title keeps the room: a phone's window drops the day.
      meta={tight ? suggestionWho(card) : suggestionByline(card)}
      label={suggestionLabel(card)}
      current={current}
      menu={menu}
      menuLabel={moreLabel(card.title)}
      track="Suggestion"
      onOpen={onOpen}
      trailing={
        <div
          data-marks=""
          className={
            tight
              ? "fr:flex fr:flex-col-reverse fr:items-end fr:gap-1"
              : "fr:flex fr:items-center fr:gap-3"
          }
        >
          <StateSymbol state={card.state} />
          {tight ? null : card.upvote_chapters === null ? (
            <UpvoterFaces card={card} counted />
          ) : (
            <span className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
              {WORDS.chapters(card.upvote_chapters)}
            </span>
          )}
          {card.answered && !(tight && card.state !== "open") ? (
            <FrappFace />
          ) : null}
          <span
            aria-hidden="true"
            className={cn(
              "fr:flex fr:items-center fr:gap-1.5 fr:text-meta fr:text-text-muted",
              // Every row's symbol under the last one's, whatever the count.
              !tight && "fr:w-10",
            )}
          >
            <S.thread className="fr:size-icon-small fr:shrink-0" />
            {card.comments.toLocaleString("en-US")}
          </span>
        </div>
      }
    />
  );
}

/** One like what is being typed, in New suggestion: upvote it or open it. */
export function SuggestionMatchRow({
  card,
  onOpen,
  onUpvote,
}: {
  card: SuggestionCard;
  onOpen: () => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  return (
    <Row
      lead={<UpvoteTile card={card} onUpvote={onUpvote} />}
      title={<EmojiText text={card.title} />}
      wrap
      meta={WORDS.comments(card.comments)}
      label={suggestionLabel(card)}
      track="Suggestion match"
      onOpen={onOpen}
    />
  );
}
