"use client";

import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { suggestionFaces } from "@repo/hooks/suggestions-board";
import { faceTint } from "@repo/theme/tokens";
import {
  SUGGESTION_WORDS as WORDS,
  type SuggestionCard,
  type SuggestionPerson,
  type SuggestionState,
} from "@repo/validation";
import { SYSTEM_AVATAR_SRC } from "../chat/row-people";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Face, FaceStack, type FaceSize } from "../ui/face";
import { FactSymbol } from "../ui/fact-symbol";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { pressAttributes } from "../ui/press-name";
import { S } from "../ui/symbol";

/** What a press on an upvote is recorded as, wherever it is drawn. */
const UPVOTE_TRACK = "Upvote";

const upvoteProps = (card: SuggestionCard) => ({
  "aria-label": `${WORDS.upvote}, ${WORDS.upvoteCount(card.upvotes)}`,
  "aria-pressed": card.upvoted,
});

/**
 * An upvote as a row's lead: an arrow over the count, in the chapter's
 * colour while yours is on it. Over the row's own press, so it never opens
 * the row.
 */
export function UpvoteTile({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  return (
    <HoverWord word={card.upvoted ? WORDS.upvoted : WORDS.upvote}>
      <button
        {...pressAttributes(UPVOTE_TRACK)}
        {...upvoteProps(card)}
        type="button"
        onClick={() => onUpvote(card)}
        className={cn(
          "fr:relative fr:z-sticky fr:flex fr:size-12 fr:shrink-0 fr:cursor-pointer fr:flex-col fr:items-center fr:justify-center fr:rounded-tile fr:border fr:p-0 fr:text-meta fr:font-bold fr:transition-colors",
          card.upvoted
            ? "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text"
            : "fr:border-control-edge fr:bg-transparent fr:text-text fr:hover:bg-fill-hover fr:active:bg-fill-active",
          FOCUS_CLASS,
        )}
      >
        <S.arrowUp aria-hidden="true" className="fr:size-icon-small" />
        {card.upvotes.toLocaleString("en-US")}
      </button>
    </HoverWord>
  );
}

/** The same upvote on the suggestion's own pane. */
export function UpvoteButton({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  return (
    <HoverWord word={card.upvoted ? WORDS.upvoted : WORDS.upvote}>
      <Button
        {...upvoteProps(card)}
        track={UPVOTE_TRACK}
        variant={card.upvoted ? "quietOn" : "quiet"}
        onClick={() => onUpvote(card)}
        className="fr:shrink-0"
      >
        <S.arrowUp aria-hidden="true" className="fr:size-icon-small" />
        {card.upvotes.toLocaleString("en-US")}
      </Button>
    </HoverWord>
  );
}

/** Frapp's own mark, in the gold Frapp speaks in. */
export function FrappFace({ size = "small" }: { size?: FaceSize }) {
  return (
    <Face
      name={WORDS.frapp}
      src={SYSTEM_AVATAR_SRC}
      shape="thing"
      size={size}
      className="fr:border fr:border-house-gold-line"
    />
  );
}

/**
 * Who a suggestion or a comment is from. Someone whose name this viewer
 * may not see is a person on a tint, the same one through one thread.
 */
export function WhoFace({
  author,
  fromTeam = false,
  person = 0,
  size = "small",
}: {
  author: SuggestionPerson | null;
  fromTeam?: boolean;
  /** `SuggestionComment.person`: 0 is who suggested it. */
  person?: number | null;
  size?: FaceSize;
}) {
  const paint = useMemberAvatarPaint();
  if (fromTeam) return <FrappFace size={size} />;
  if (author) {
    return (
      <Face
        name={author.name}
        src={author.avatar_url}
        tint={paint(author.user_id, null)}
        size={size}
      />
    );
  }
  return (
    <Face
      name={WORDS.another}
      tint={faceTint[(person ?? 0) % faceTint.length]}
      size={size}
    >
      <S.person aria-hidden="true" />
    </Face>
  );
}

/** Your own chapter's upvoters, and how many more there are. */
export function UpvoterFaces({
  card,
  counted = false,
}: {
  card: SuggestionCard;
  /** Say "+9" after them; the pane says it in words instead. */
  counted?: boolean;
}) {
  const { people, more } = suggestionFaces(card);
  if (people.length === 0) return null;
  return (
    <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-1.5">
      <FaceStack>
        {people.map((person) => (
          <WhoFace key={person.user_id} author={person} />
        ))}
      </FaceStack>
      {counted && more > 0 ? (
        <span className="fr:text-meta fr:text-text-muted">
          +{more.toLocaleString("en-US")}
        </span>
      ) : null}
    </span>
  );
}

const STATE_SYMBOLS = {
  building: <S.building />,
  built: <S.done />,
  closed: <S.excused />,
} as const;

/** What Frapp has done with it: gold for the two that came of it. */
export function StateSymbol({
  state,
  worded = false,
}: {
  state: SuggestionState;
  /** Its word beside it, where there is room (the pane). */
  worded?: boolean;
}) {
  if (state === "open") return null;
  return (
    <FactSymbol
      icon={STATE_SYMBOLS[state]}
      word={WORDS.states[state]}
      label={worded ? WORDS.states[state] : undefined}
      tone={state === "closed" ? "quiet" : "gold"}
      className="fr:pointer-events-auto"
    />
  );
}
