import { look } from "../look/look";

/** What the chapter rates someone: a star, the figure, and how many said so. */
export const ratingLook = look({
  name: "rating",
  variants: { on: ["card", "stub", "row"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 1.5,
      },
      when: { on: { row: { gap: 1 } } },
    },
    star: {
      base: { width: 4.5, height: 4.5 },
      when: { on: { row: { width: 4, height: 4 } } },
    },
    shape: {
      base: { fill: "houseGold" },
      when: {
        on: { stub: { fill: "paper.ink" }, row: { fill: "textMuted" } },
      },
    },
    average: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: {
        on: {
          stub: { color: "paper.ink" },
          row: { text: "body", textWeight: "semibold", color: "text" },
        },
      },
    },
    from: {
      base: { text: "body", color: "paper.inkLight" },
      when: {
        on: { stub: { color: "paper.ink" }, row: { color: "textMuted" } },
      },
    },
  },
});
export type RatingLook = typeof ratingLook;
