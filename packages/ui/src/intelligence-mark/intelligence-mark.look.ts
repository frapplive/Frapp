import { look } from "../look/look";

/** Frapp Intelligence's name as its own mark: one word of it in the gold. */
export const intelligenceMarkLook = look({
  name: "intelligence-mark",
  variants: { size: ["label", "bodyLarge", "title"] },
  parts: {
    name: {
      base: {
        flexShrink: 1,
        text: "body",
        textWeight: "semibold",
        color: "text",
      },
      when: {
        size: {
          label: { text: "label", textWeight: "semibold" },
          bodyLarge: { text: "bodyLarge", textWeight: "semibold" },
          title: { text: "title", textWeight: "semibold" },
        },
      },
    },
    second: { run: true, base: { textWeight: "light", color: "houseGold" } },
  },
});
export type IntelligenceMarkLook = typeof intelligenceMarkLook;
