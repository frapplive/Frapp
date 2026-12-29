import { look } from "../look/look";

/** Whose chapter someone speaks for, after their name. */
export const chapterTagLook = look({
  name: "chapter-tag",
  // Words on the chapter's own color.
  variants: { ink: ["dark", "light"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "center",
        flexShrink: 1,
        overflow: "hidden",
        borderRadius: "mark",
      },
    },
    // The letters keep their room: a long role is cut before any of them.
    stub: { base: { maxWidth: "full", paddingLeft: 1, paddingRight: 1 } },
    letters: {
      base: { text: "caption", textWeight: "bold" },
      when: {
        ink: {
          dark: { color: "paper.ink" },
          light: { color: "paper.inkLight" },
        },
      },
    },
    rest: { base: { flexShrink: 1, paddingLeft: 1.5, paddingRight: 1.5 } },
    role: {
      base: {
        text: "caption",
        textWeight: "semibold",
        color: "paper.inkLight",
      },
    },
  },
});
export type ChapterTagLook = typeof chapterTagLook;
