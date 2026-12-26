import { inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/** What a file is, before its name: a small sheet in its kind's color. */
export const fileTileLook = look({
  name: "file-tile",
  variants: { color: TICKET_COLOURS },
  parts: {
    frame: {
      base: {
        width: "fileTile",
        height: "fileTileTall",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "chip",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    letters: { base: { text: "meta", textWeight: "bold", color: "paper.ink" } },
  },
});
export type FileTileLook = typeof fileTileLook;
