import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { suggestionFaces } from "@repo/hooks/suggestions-board";
import {
  SUGGESTION_WORDS as WORDS,
  type SuggestionCard,
  type SuggestionPerson,
  type SuggestionState,
} from "@repo/validation";
import { systemAvatar } from "../chat/system-avatar";
import { color, faceTint, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Face, type FaceSize } from "@repo/ui/phone/face";
import { FaceStack } from "@repo/ui/phone/face-stack";
import { FactSymbol } from "@repo/ui/phone/word-mark";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/** What a press on an upvote is recorded as, wherever it is drawn. */
const UPVOTE_TRACK = "Upvote";

const upvoteLabel = (card: SuggestionCard) =>
  `${card.upvoted ? WORDS.upvoted : WORDS.upvote}, ${WORDS.upvoteCount(card.upvotes)}`;

/**
 * An upvote before a row's words (`Row`'s `leadControl`): an arrow over the
 * count, in the chapter's colour while yours is on it.
 */
export function UpvoteTile({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const accent = useAccent();
  const ink = card.upvoted ? accent.text : color.text;
  return (
    <Pressable
      {...pressTag(UPVOTE_TRACK)}
      accessibilityRole="button"
      accessibilityLabel={upvoteLabel(card)}
      accessibilityState={{ selected: card.upvoted }}
      onPress={() => onUpvote(card)}
      style={({ pressed }) => [
        styles.tile,
        card.upvoted && { backgroundColor: accent.subtleBg },
        pressed && styles.held,
      ]}
    >
      <Symbol name="arrowUp" size="small" tint={ink} />
      <Text style={[styles.count, { color: ink }]}>
        {card.upvotes.toLocaleString("en-US")}
      </Text>
    </Pressable>
  );
}

/** The same upvote on the suggestion's own screen. */
export function UpvoteButton({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  return (
    <Button
      variant={card.upvoted ? "quietOn" : "quiet"}
      symbol="arrowUp"
      label={card.upvotes.toLocaleString("en-US")}
      says={upvoteLabel(card)}
      track={UPVOTE_TRACK}
      onPress={() => onUpvote(card)}
    />
  );
}

/** Frapp's own mark, in the gold Frapp speaks in. */
export function FrappFace({ size: step = "small" }: { size?: FaceSize }) {
  return (
    <View style={styles.frapp}>
      <Face name={WORDS.frapp} src={systemAvatar()} shape="thing" size={step} />
      <View pointerEvents="none" style={styles.frame} />
    </View>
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
  size: step = "small",
}: {
  author: SuggestionPerson | null;
  fromTeam?: boolean;
  /** `SuggestionComment.person`: 0 is who suggested it. */
  person?: number | null;
  size?: FaceSize;
}) {
  const paint = useMemberAvatarPaint();
  if (fromTeam) return <FrappFace size={step} />;
  return author ? (
    <Face
      name={author.name}
      src={author.avatar_url}
      tint={paint(author.user_id, null)}
      size={step}
    />
  ) : (
    <Face
      name={WORDS.another}
      tint={faceTint[(person ?? 0) % faceTint.length]}
      symbol="person"
      size={step}
    />
  );
}

/** Your own chapter's upvoters, and how many more there are. */
export function UpvoterFaces({
  card,
  counted = false,
}: {
  card: SuggestionCard;
  /** Say "+9" after them; the suggestion's screen says it in words. */
  counted?: boolean;
}) {
  const { people, more } = suggestionFaces(card);
  if (people.length === 0) return null;
  return (
    <View style={styles.upvoters}>
      <FaceStack>
        {people.map((person) => (
          <WhoFace key={person.user_id} author={person} />
        ))}
      </FaceStack>
      {counted && more > 0 ? (
        <Text style={styles.more}>+{more.toLocaleString("en-US")}</Text>
      ) : null}
    </View>
  );
}

const STATE_SYMBOLS: Record<Exclude<SuggestionState, "open">, SymbolName> = {
  building: "building",
  built: "done",
  closed: "excused",
};

/** What Frapp has done with it: gold for the two that came of it. */
export function StateSymbol({
  state,
  worded = false,
}: {
  state: SuggestionState;
  /** Its word beside it, where there is room (the suggestion's screen). */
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

const styles = StyleSheet.create({
  tile: {
    width: size.touch,
    height: size.composer,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    backgroundColor: color.fillControl,
  },
  held: { backgroundColor: color.fillControlPressed },
  count: text("meta", "bold"),
  // The mark's own size, not its row's height.
  frapp: { alignSelf: "flex-start" },
  // Over the mark's edge, so the words beside it start where a face's do.
  frame: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: color.houseGoldLine,
  },
  upvoters: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  more: { ...text("meta"), color: color.textMuted },
});
