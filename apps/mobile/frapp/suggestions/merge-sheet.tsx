import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { suggestionByline } from "@repo/hooks/suggestions-board";
import { useSuggestionBoard } from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_WORDS as WORDS,
  nothingMatchesLine,
  type SuggestionCard,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/** Which suggestion this one is folded into: Frapp's team only. */
export function MergeSheet({
  from,
  onPick,
  onClose,
}: {
  from: SuggestionCard;
  onPick: (into: SuggestionCard) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const board = useSuggestionBoard("top", typed);
  const others = board.items.filter(({ id }) => id !== from.id);
  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.mergeTitle}
      meta={from.title}
      track="Merge suggestion"
      height="tall"
    >
      <View style={styles.body}>
        <SearchField
          value={typed}
          onChange={setTyped}
          placeholder={WORDS.search(board.total)}
        />
        {board.read.isError && others.length === 0 ? (
          <ErrorCard
            title={WORDS.loadFailed}
            error={board.read.error}
            retrying={board.read.isFetching}
            onRetry={() => void board.read.refetch()}
          />
        ) : board.read.isPending ? (
          <Skeleton label={WORDS.loading}>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        ) : others.length === 0 ? (
          <EmptyLine
            line={board.query ? nothingMatchesLine(board.query) : WORDS.none}
          />
        ) : (
          <Group>
            {others.map((card) => (
              <Row
                key={card.id}
                title={card.title}
                wrap
                meta={`${WORDS.upvoteCount(card.upvotes)} · ${suggestionByline(card)}`}
                track="Merge into"
                onOpen={() => onPick(card)}
              />
            ))}
          </Group>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
});
