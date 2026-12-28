import type { MadeRow } from "@repo/hooks/use-made-rows";

export type MadeRowsProps = { rows: readonly MadeRow[] };

/** What its mark and its words wear. One on its way turns, and has no mark. */
export const madeRowIs = (state: MadeRow["state"]) =>
  state === "doing" ? undefined : state;
