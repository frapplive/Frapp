import { look } from "../look/look";

/**
 * Something anyone may take, as a flyer: what it is on a white sheet, and
 * tabs to tear off along the bottom.
 */
export const flyerLook = look({
  name: "flyer",
  variants: {
    size: ["square"],
    lean: ["left", "right"],
    state: ["held"],
    at: ["first"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        paper: "sheet",
        borderRadius: "bar",
        shadow: "paper",
      },
      when: {
        // As tall as the one beside it.
        size: { square: { flexGrow: 1 } },
        lean: { left: { rotate: "left" }, right: { rotate: "right" } },
      },
    },
    words: {
      base: {
        flexGrow: 1,
        paddingVertical: 4,
        paddingLeft: 4,
        paddingRight: 4,
      },
      when: {
        size: {
          square: { paddingVertical: 3, paddingLeft: 3, paddingRight: 3 },
        },
      },
    },
    title: {
      base: { text: "heading", textWeight: "bold", color: "paper.ink" },
      when: { size: { square: { text: "title", textWeight: "bold" } } },
    },
    line: {
      base: { text: "label", color: "paper.inkMuted", marginTop: 0.5 },
    },
    tear: { base: { width: "full", height: 0.5 } },
    cut: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
    },
    holes: { base: { stroke: "paper.under" } },
    tabs: {
      base: { flexDirection: "row", width: "full", height: 16 },
      when: {
        size: { square: { height: 14 } },
        state: { held: { opacity: "disabled" } },
      },
    },
    tab: {
      base: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        borderLeftWidth: "hair",
        borderColor: "paper.under",
      },
      when: { at: { first: { borderColor: "paper.sheet" } } },
    },
    word: {
      base: {
        width: 14,
        textAlign: "center",
        text: "label",
        textWeight: "bold",
        color: "paper.stampRust",
        rotate: "tab",
      },
      when: { size: { square: { text: "meta", textWeight: "bold" } } },
    },
  },
});
export type FlyerLook = typeof flyerLook;
