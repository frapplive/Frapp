import { look } from "../look/look";

/** A message a search found: whose, from when, where, and its words. */
export const foundMessageLook = look({
  name: "found-message",
  variants: { hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
        paddingVertical: 2,
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "control",
      },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    main: { base: { flex: 1 } },
    head: { base: { flexDirection: "row", gap: 2 } },
    author: {
      base: { flex: 1, text: "label", textWeight: "semibold", color: "text" },
    },
    day: { base: { text: "small", color: "textFaint" } },
    place: { base: { text: "small", color: "textFaint" } },
    words: { base: { text: "label", color: "textMuted" } },
  },
});
export type FoundMessageLook = typeof foundMessageLook;
