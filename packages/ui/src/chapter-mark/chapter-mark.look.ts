import { look } from "../look/look";

/** A chapter's mark: its picture, or its letters on the chapter's color. */
export const chapterMarkLook = look({
  name: "chapter-mark",
  variants: {
    size: ["base", "small", "wide", "large", "page", "fill", "bare"],
    tone: ["accent", "neutral", "dark", "light"],
    // Words on its own color, or on the card it stands on bare.
    ink: ["dark", "light"],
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
          // Both grow with their letters: a longer name, or larger system text.
          small: {
            minWidth: "faceSmall",
            minHeight: "faceSmall",
            paddingLeft: 0.5,
            paddingRight: 0.5,
            borderRadius: "mark",
          },
          wide: {
            // Three Greek letters or a short name of four fit in a square, so
            // the names beside them start on one edge.
            minWidth: "control",
            minHeight: "control",
            paddingLeft: 0.5,
            paddingRight: 0.5,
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
          bare: {},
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
          small: { text: "meta", textWeight: "bold" },
          wide: { text: "label", textWeight: "bold" },
          large: { text: "body", textWeight: "bold" },
          page: { text: "heading", textWeight: "bold" },
          bare: { text: "displaySmall", textWeight: "bold" },
        },
        tone: { accent: { color: "accent.onPrimary" } },
        ink: {
          dark: { color: "paper.ink" },
          light: { color: "paper.inkLight" },
        },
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
