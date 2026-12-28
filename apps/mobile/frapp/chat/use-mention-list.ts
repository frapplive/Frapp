import { useCallback, type RefObject } from "react";
import { Platform, type TextInput } from "react-native";
import { useMentionDraft } from "@repo/hooks/use-mention-draft";
import type { DraftPicks } from "@repo/validation";

type Selection = { nativeEvent: { selection: { start: number; end: number } } };

/** The `@` and `+` lists over a field, under a finger: a tap picks. */
export function useMentionList({
  field,
  write,
  draftPicks,
  onDraftPicksChange,
  ...draft
}: Pick<
  Parameters<typeof useMentionDraft>[0],
  "text" | "write" | "mentions" | "edit" | "offersAsk"
> & {
  field: RefObject<TextInput | null>;
  /** The new message's picks, which the channel's own send empties. */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (change: (held: DraftPicks) => DraftPicks) => void;
}) {
  const placeCursor = useCallback(
    (at: number) => {
      const place = () => field.current?.setSelection?.(at, at);
      place();
      if (Platform.OS !== "android") return;
      // Android runs a field's commands before the words its runs carry reach
      // it, so while a chip is drawn the cursor above lands in the old words:
      // set it again once they have (#8369). A keystroke first cancels it.
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(place);
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    },
    [field],
  );
  const { typed, selected, setFocused, query, changesWords, ...list } =
    useMentionDraft({
      ...draft,
      write,
      placeCursor,
      kept:
        draftPicks && onDraftPicksChange
          ? { picks: draftPicks, change: onDraftPicksChange }
          : null,
    });
  // Return picks the top row, as Enter does on web, and never reaches the
  // field as a new line (one written first and taken back stays in the field's
  // height). Not on a bare `@` or `+`, where nothing names a row yet, nor on
  // one already written whole, where the pick would change nothing.
  const [top] = query?.words ? list.rows : [];
  const returnPicks = top && changesWords(top) ? top : null;

  return {
    ...list,
    fieldProps: {
      onChangeText: (next: string) => {
        typed(next);
        write(next);
      },
      submitBehavior: returnPicks ? ("submit" as const) : ("newline" as const),
      onSubmitEditing: () => {
        if (returnPicks) list.pick(returnPicks);
      },
      onSelectionChange: ({ nativeEvent: { selection } }: Selection) =>
        selected(selection.start, selection.end),
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
  };
}
