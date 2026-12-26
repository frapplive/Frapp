import type { fileTileLook } from "./file-tile.look";
import type { FileTileProps } from "./file-tile.model";

type Part = keyof typeof fileTileLook.parts;

/** Every state a file's tile can be in, and the parts either drawing must show. */
export const fileTileStates: Record<
  string,
  { props: FileTileProps; draws: Part[] }
> = {
  "a spreadsheet": {
    props: { says: "XLS", color: "green" },
    draws: ["frame", "letters"],
  },
  "a file of no kind there are letters for": {
    props: { says: { mark: "o" }, color: "plain" },
    draws: ["frame"],
  },
};
