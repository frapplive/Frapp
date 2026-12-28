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
import { EmojiText } from "@repo/ui/web/emoji";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import { UpvoteTile } from "@repo/ui/web/upvote";
import { FrappFace, StateSymbol, UpvoterFaces } from "./parts";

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
  /** A phone's window: no faces and no day, and the marks under the name. */
  tight: boolean;
  menu: () => readonly MenuEntry[];
  onOpen: () => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const comments = (
    <span
      aria-hidden="true"
      className={cn(
        "fr:flex fr:items-center fr:gap-1.5 fr:text-meta fr:text-text-muted",
        // Every row's symbol under the last one's, whatever the count.
        !tight && "fr:w-10",
      )}
    >
      <Symbol name="thread" size="small" />
      {card.comments.toLocaleString("en-US")}
    </span>
  );
  return (
    <Row
      lead={
        <UpvoteTile
          count={card.upvotes}
          yours={card.upvoted}
          onPress={() => onUpvote(card)}
        />
      }
      title={<EmojiText text={card.title} />}
      wrap={tight}
      meta={tight ? suggestionWho(card) : suggestionByline(card)}
      detail={
        // The title keeps the room beside the upvote to itself.
        tight ? (
          <span className="fr:flex fr:items-center fr:gap-2.5">
            {comments}
            <StateSymbol state={card.state} />
            {card.answered ? <FrappFace size="tiny" /> : null}
          </span>
        ) : undefined
      }
      label={suggestionLabel(card)}
      current={current}
      menu={menu}
      menuLabel={moreLabel(card.title)}
      track="Suggestion"
      onOpen={onOpen}
      trailing={
        tight ? undefined : (
          <div className="fr:flex fr:items-center fr:gap-3">
            <StateSymbol state={card.state} />
            {card.upvote_chapters === null ? (
              <UpvoterFaces card={card} counted />
            ) : (
              <span className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
                {WORDS.chapters(card.upvote_chapters)}
              </span>
            )}
            {card.answered ? <FrappFace /> : null}
            {comments}
          </div>
        )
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
      lead={
        <UpvoteTile
          count={card.upvotes}
          yours={card.upvoted}
          onPress={() => onUpvote(card)}
        />
      }
      title={<EmojiText text={card.title} />}
      wrap
      meta={WORDS.comments(card.comments)}
      label={suggestionLabel(card)}
      track="Suggestion match"
      onOpen={onOpen}
      trailing={
        card.state === "open" ? undefined : <StateSymbol state={card.state} />
      }
    />
  );
}
