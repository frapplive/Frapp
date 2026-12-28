import type { ReactTestInstance } from "react-test-renderer";
import { drawnText } from "@/test/screen-text";

/** The list a field opens as someone types (`SuggestList`), or `null`. */
export const suggestList = (root: ReactTestInstance) =>
  root.findAll(({ props }) => props.testID === "suggest-list.list")[0] ?? null;

/** Its rows, in order. */
export const suggestRows = (root: ReactTestInstance) =>
  suggestList(root)?.findAll(({ type }) => (type as unknown) === "Pressable") ??
  [];

/** The one row that says `words`. */
export const suggestRow = (root: ReactTestInstance, words: string) => {
  const rows = suggestRows(root).filter((row) =>
    drawnText(row).includes(words),
  );
  if (rows.length !== 1) throw new Error(`${rows.length} rows say "${words}"`);
  return rows[0]!;
};
