import { look } from "../look/look";

/** A chapter's mark: its picture, or its letters on the chapter's color. */
export const chapterMarkLook = look({
  name: "chapter-mark",
  variants: {
    size: ["base", "wide", "large", "page", "fill"],
    tone: ["accent", "neutral", "dark", "light"],
  },
  parts: {
    frame: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      },
      when: {
        size: {
          base: { width: "mark", height: "mark", borderRadius: "tile" },
          // It grows with its letters: a longer name, or larger system text.
          wide: {
            minWidth: "markWide",
            minHeight: "mark",
            paddingLeft: 1,
            paddingRight: 1,
            borderRadius: "tile",
          },
          large: {
            width: "faceLarge",
            height: "faceLarge",
            borderRadius: "tile",
          },
          page: {
            width: "markLarge",
            height: "markLarge",
            borderRadius: "group",
          },
          fill: { width: "full", height: "full" },
        },
        tone: {
          accent: { backgroundColor: "accent.primary" },
          neutral: { backgroundColor: "fillActive" },
          dark: { backgroundColor: "paper.ink" },
          light: { backgroundColor: "paper.inkLight" },
        },
      },
    },
    picture: { base: { width: "full", height: "full" } },
    letters: {
      base: { text: "label", textWeight: "bold", color: "text" },
      when: {
        size: {
          wide: { text: "meta", textWeight: "bold" },
          large: { text: "body", textWeight: "bold" },
          page: { text: "heading", textWeight: "bold" },
        },
        tone: { accent: { color: "accent.onPrimary" } },
      },
    },
    /** Letters drawn to fill whatever holds the mark. */
    shape: {
      base: { fill: "text" },
      when: { tone: { accent: { fill: "accent.onPrimary" } } },
    },
  },
});
export type ChapterMarkLook = typeof chapterMarkLook;
