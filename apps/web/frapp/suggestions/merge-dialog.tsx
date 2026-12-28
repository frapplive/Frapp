"use client";

import { useState } from "react";
import { suggestionByline } from "@repo/hooks/suggestions-board";
import { useSuggestionBoard } from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_WORDS as WORDS,
  nothingMatchesLine,
  type SuggestionCard,
} from "@repo/validation";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { SearchField } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";

/** Which suggestion this one is folded into: Frapp's team only. */
export function MergeDialog({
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
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      size="wide"
      title={WORDS.mergeTitle}
      line={from.title}
      track="suggestions: merge"
      actions={<DialogCancel />}
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        <SearchField
          size="base"
          autoFocus
          value={typed}
          onChange={setTyped}
          placeholder={WORDS.search(board.total)}
        />
        {/* One height, so the search stays put as the list narrows. */}
        <div className="fr:h-picker-list fr:overflow-y-auto">
          {board.read.isError && others.length === 0 ? (
            <ErrorCard
              title={WORDS.loadFailed}
              error={board.read.error}
              retrying={board.read.isFetching}
              onRetry={() => void board.read.refetch()}
            />
          ) : board.read.isPending ? (
            <Skeleton label={WORDS.loading}>
              <Group>
                <SkeletonRow lead="none" />
                <SkeletonRow lead="none" />
              </Group>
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
                  meta={`${WORDS.upvoteCount(card.upvotes)} · ${suggestionByline(card)}`}
                  track="Merge into"
                  onOpen={() => onPick(card)}
                />
              ))}
            </Group>
          )}
        </div>
      </div>
    </Dialog>
  );
}
