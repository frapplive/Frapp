import { look } from "../look/look";

/** Who sent a message and when. */
export const bylineLook = look({
  name: "byline",
  variants: { side: ["own"], place: ["lead", "gutter"], hover: ["line"] },
  parts: {
    row: {
      base: { flexDirection: "row", flexWrap: "wrap", columnGap: 2 },
      when: { side: { own: { alignSelf: "flex-end" } } },
    },
    name: {
      base: {
        flexShrink: 1,
        text: "body",
        textWeight: "semibold",
        color: "text",
      },
      when: {
        // On the words' own first line, so one step above them.
        place: { lead: { text: "title", textWeight: "bold" } },
        hover: { line: { textDecorationLine: "underline" } },
      },
    },
    time: {
      base: { text: "small", color: "textMuted" },
      when: { place: { gutter: { text: "caption" } } },
    },
  },
});
export type BylineLook = typeof bylineLook;
