import { SuggestList } from "@repo/ui/phone/suggest-list";
import { FrappIntelligenceMark } from "../ask/wordmark";
import type { useMentionList } from "./use-mention-list";

/** The `@` and `+` list a field opens (`useMentionList`). */
export function MentionList({
  list: { open, rows, said, pick },
}: {
  list: ReturnType<typeof useMentionList>;
}) {
  if (!open) return null;
  return (
    <SuggestList
      label={said.label}
      rows={said.rows.map(({ asks, ...row }) =>
        asks
          ? { ...row, wordmark: <FrappIntelligenceMark size="body" /> }
          : row,
      )}
      onPick={(index) => {
        const row = rows[index];
        if (row) pick(row);
      }}
    />
  );
}
