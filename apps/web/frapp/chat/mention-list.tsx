import { SuggestList } from "@repo/ui/web/suggest-list";
import { FrappIntelligenceMark } from "../ask/wordmark";
import type { useMentionList } from "./use-mention-list";

/** The `@` and `+` list a field opens (`useMentionList`). */
export function MentionList({
  list: { open, popup, rows, said, current, pick },
  below,
}: {
  list: ReturnType<typeof useMentionList>;
  /** Under the field: one at the top of a dialog, which would clip it. */
  below?: boolean;
}) {
  if (!open || !popup) return null;
  return (
    <SuggestList
      id={popup.controls}
      label={said.label}
      rows={said.rows.map(({ asks, ...row }) =>
        asks
          ? { ...row, wordmark: <FrappIntelligenceMark size="label" /> }
          : row,
      )}
      lit={current}
      onPick={(index) => {
        const row = rows[index];
        if (row) pick(row);
      }}
      below={below}
    />
  );
}
