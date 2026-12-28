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
import { Face, type FaceSize } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { FactSymbol } from "@repo/ui/web/word-mark";

/** Frapp's own mark, in the gold Frapp speaks in. */
export function FrappFace({ size = "small" }: { size?: FaceSize }) {
  return (
    <Face
      name={WORDS.frapp}
      src={SYSTEM_AVATAR_SRC}
      shape="thing"
      size={size}
      gold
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
      symbol="person"
    />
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
  building: "building",
  built: "done",
  closed: "excused",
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
      symbol={STATE_SYMBOLS[state]}
      word={WORDS.states[state]}
      label={worded ? WORDS.states[state] : undefined}
      tone={state === "closed" ? "quiet" : "gold"}
    />
  );
}
