import { look } from "../look/look";

const PRESSED = { opacity: "pressed" } as const;

/**
 * What a page is showing, as a word with a chevron. In ink, since a view is not
 * a selection of a thing; in the chapter's color while a filter narrows it.
 */
export const viewWordLook = look({
  name: "view-word",
  variants: {
    filtered: ["on"],
    // On colored card (Calendar's month), in that card's own ink.
    on: ["band"],
    press: ["word"],
    open: ["word"],
  },
  parts: {
    word: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        borderRadius: "chip",
        color: "text",
      },
      when: {
        filtered: { on: { color: "accent.text" } },
        on: { band: { color: "paper.inkLight" } },
        press: { word: PRESSED },
        open: { word: PRESSED },
      },
    },
    // In the color of its word.
    words: { base: { text: "body", textWeight: "semibold", flexShrink: 1 } },
    chevron: {
      base: { color: "textMuted" },
      when: {
        filtered: { on: { color: "accent.text" } },
        on: { band: { color: "paper.inkLight" } },
      },
    },
    // Another view has something waiting on someone.
    waits: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "warn",
      },
    },
  },
});
export type ViewWordLook = typeof viewWordLook;
