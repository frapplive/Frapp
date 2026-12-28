import type { SortableRowSaid } from "./sortable.model";

type Row = SortableRowSaid & { meta?: string };
const main = ["main", "words", "title"];

/** Every way a row reads, and the parts both drawings show for it in a list that moves. */
export const sortableStates: Record<string, { row: Row; draws: string[] }> = {
  "a line": {
    row: { key: "a", label: "Formal moves", title: "Formal moves" },
    draws: ["row", "grip", ...main],
  },
  "with where it came from": {
    row: {
      key: "a",
      label: "A second washer",
      title: "A second washer",
      meta: "Tabled from Sunday, November 29",
    },
    draws: ["row", "grip", ...main, "meta"],
  },
  "a sub-item": {
    row: { key: "a", label: "Deposits", title: "Deposits", depth: 1 },
    draws: ["row", "grip", "step", ...main],
  },
  "done with": {
    row: {
      key: "a",
      label: "Quiet hours",
      title: "Quiet hours",
      quiet: true,
      struck: true,
    },
    draws: ["row", "grip", ...main],
  },
  "a thing by its name": {
    row: { key: "a", label: "Interested", title: "Interested", strong: true },
    draws: ["row", "grip", ...main],
  },
  "one that stays where it is": {
    row: { key: "a", label: "Signed up", title: "Signed up", fixed: true },
    draws: ["row", "grip", ...main],
  },
};
