import { look } from "../look/look";

/** What is happening to a ticket's event this minute, with a lit dot. */
export const nowLook = look({
  name: "now",
  variants: {},
  parts: {
    frame: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    dot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.inkLate",
      },
    },
    word: {
      base: { text: "body", textWeight: "bold", color: "paper.inkRustLight" },
    },
  },
});
export type NowLook = typeof nowLook;
