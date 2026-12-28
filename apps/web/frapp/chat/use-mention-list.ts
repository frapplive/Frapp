import {
  useCallback,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { useMentionDraft } from "@repo/hooks/use-mention-draft";
import { suggestRowId, suggestStep } from "@repo/ui/web/suggest-list";
import { NO_DRAFT_PICKS, type DraftPicks } from "@repo/validation";

/**
 * The `@` and `+` lists over a field, by its keys: the cursor never leaves the
 * field, the arrows move through the rows, Enter or Tab picks (Shift+Tab still
 * leaves) and Escape closes the list and nothing else. With no row to offer it
 * isn't drawn, so Enter sends as ever.
 */
export function useMentionList({
  field,
  draftPicks,
  onDraftPicksChange,
  listId,
  ...draft
}: Pick<
  Parameters<typeof useMentionDraft>[0],
  "text" | "write" | "mentions" | "edit" | "offersAsk"
> & {
  field: RefObject<HTMLTextAreaElement | null>;
  /** The list's id, which its rows' are made of. */
  listId: string;
  /** The new message's picks, where its words are kept beyond this composer. */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (picks: DraftPicks) => void;
}) {
  const placeCursor = useCallback(
    (at: number) => field.current?.setSelectionRange(at, at),
    [field],
  );
  const { selected, setFocused, dismiss, query, ...list } = useMentionDraft({
    ...draft,
    placeCursor,
    kept:
      draftPicks && onDraftPicksChange
        ? {
            picks: draftPicks,
            change: (change) => onDraftPicksChange(change(draftPicks)),
            spend: () => onDraftPicksChange(NO_DRAFT_PICKS),
          }
        : null,
  });
  const { open, rows, pick } = list;
  // A new query starts at the first row.
  const [pointed, setPointed] = useState({ of: query?.key, at: 0 });
  if (pointed.of !== query?.key) setPointed({ of: query?.key, at: 0 });
  const current = open ? Math.min(pointed.at, rows.length - 1) : -1;
  const row = rows[current];
  const lit = list.said.rows[current];

  return {
    ...list,
    current,
    /** What the field tells a reader about the list and the row it points at. */
    popup: open
      ? {
          controls: listId,
          active: lit && suggestRowId(listId, lit.key),
        }
      : null,
    fieldProps: {
      onSelect: () => {
        const at = field.current;
        if (at) selected(at.selectionStart, at.selectionEnd);
      },
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
    /** Whether it took the key, so the field's own Enter and Escape stand down. */
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (!open || event.nativeEvent.isComposing) return false;
      const { key, shiftKey } = event;
      const next = suggestStep(key, current, rows.length);
      if (next !== null) setPointed({ of: query?.key, at: next });
      else if ((key === "Enter" || key === "Tab") && !shiftKey) {
        if (row) pick(row);
      } else if (key === "Escape") dismiss();
      else return false;
      event.preventDefault();
      return true;
    },
  };
}
