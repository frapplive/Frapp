import { look } from "../look/look";

/** A small drawn mark: the plus before a line still to write, a check. */
export const glyphLook = look({
  name: "glyph",
  variants: {
    size: ["small"],
    tone: ["ink", "card", "page", "good"],
  },
  parts: {
    frame: {
      base: { width: 5, height: 5 },
      when: { size: { small: { width: 4, height: 4 } } },
    },
    pen: {
      base: { stroke: "paper.ink" },
      when: {
        tone: {
          ink: { stroke: "paper.ink" },
          card: { stroke: "paper.inkLightMuted" },
          page: { stroke: "textMuted" },
          good: { stroke: "ok" },
        },
      },
    },
  },
});
export type GlyphLook = typeof glyphLook;
