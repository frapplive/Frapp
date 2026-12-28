import { StyleSheet, Text, View } from "react-native";
import { suggestionLabel, suggestionWho } from "@repo/hooks/suggestions-board";
import {
  SUGGESTION_WORDS as WORDS,
  type SuggestionCard,
} from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Row } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";
import { UpvoteTile } from "@repo/ui/phone/upvote";
import { FrappFace, StateSymbol, UpvoterFaces } from "./parts";

/**
 * A suggestion in the board's list: its upvote, what it asks for, whose it
 * is with your chapter's upvoters beside that, and what has come of it.
 * Holding it opens its menu. The day it was posted is on its own screen.
 */
export function SuggestionRow({
  card,
  menu,
  onOpen,
  onUpvote,
}: {
  card: SuggestionCard;
  menu: readonly MenuEntry[];
  onOpen: () => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const who = suggestionWho(card);
  // Only Frapp's team is told how many chapters.
  const chapters = card.upvote_chapters;
  return (
    <Row
      leadControl={
        <UpvoteTile
          count={card.upvotes}
          yours={card.upvoted}
          onPress={() => onUpvote(card)}
        />
      }
      title={card.title}
      wrap
      meta={chapters === null ? who : `${who} · ${WORDS.chapters(chapters)}`}
      metaEnd={
        chapters === null ? <UpvoterFaces card={card} counted /> : undefined
      }
      label={suggestionLabel(card)}
      menu={menu}
      track="Suggestion"
      onOpen={onOpen}
      trailing={
        <View style={styles.marks}>
          <View style={styles.comments}>
            <Symbol name="thread" size="small" tint={color.textMuted} />
            <Text style={styles.count}>
              {card.comments.toLocaleString("en-US")}
            </Text>
          </View>
          {card.state !== "open" || card.answered ? (
            <View style={styles.came}>
              <StateSymbol state={card.state} />
              {card.answered ? <FrappFace size="tiny" /> : null}
            </View>
          ) : null}
        </View>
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
      leadControl={
        <UpvoteTile
          count={card.upvotes}
          yours={card.upvoted}
          onPress={() => onUpvote(card)}
        />
      }
      title={card.title}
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

const styles = StyleSheet.create({
  marks: { alignItems: "flex-end", gap: space[1] },
  comments: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  came: { flexDirection: "row", alignItems: "center", gap: space[1] },
  count: { ...text("meta"), color: color.textMuted },
});
