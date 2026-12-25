import { look } from "../look/look";

/**
 * Something that waits on somebody, as a note on a slip of paper: a corner
 * folded over, a box to tick or a paper clip, what it is, and when. Two stand
 * side by side as squares, one alone is a strip, and the web's sidebar has a
 * small one.
 */
export const noteLook = look({
  name: "note",
  variants: {
    size: ["strip", "square", "small"],
    paper: ["sheet", "yellow", "peach"],
    lean: ["left", "right"],
    line: ["late"],
    state: ["done"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: "note",
        paddingVertical: 3,
        paddingLeft: 3.5,
        paddingRight: 4,
        borderTopLeftRadius: "bar",
        borderBottomLeftRadius: "bar",
        borderTopRightRadius: "bar",
        borderBottomRightRadius: "pane",
        shadow: "paper",
      },
      when: {
        size: {
          square: {
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 2.5,
            minHeight: "noteSquare",
            // As tall as the one beside it.
            flexGrow: 1,
            paddingVertical: 3.5,
            paddingRight: 3.5,
          },
          small: {
            gap: 2,
            minHeight: 0,
            paddingVertical: 2,
            paddingLeft: 2.5,
            paddingRight: 3,
            borderBottomRightRadius: "group",
          },
        },
        paper: {
          sheet: { paper: "sheet" },
          yellow: { paper: "yellow" },
          peach: { paper: "peach" },
        },
        lean: { left: { rotate: "left" }, right: { rotate: "right" } },
      },
    },
    lead: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        color: "paper.stampRust",
      },
      // The box's width, so the words of a column of notes line up.
      when: { size: { small: { width: 5 } } },
    },
    box: {
      base: { width: 7, height: 7 },
      when: { size: { small: { width: 5, height: 5 } } },
    },
    boxLine: { base: { stroke: "paper.ink" } },
    tick: { base: { stroke: "paper.ink" } },
    words: {
      base: { width: "full" },
      when: {
        size: { strip: { flex: 1 }, small: { flex: 1 } },
        state: { done: { opacity: "over" } },
      },
    },
    title: {
      base: { text: "title", textWeight: "bold", color: "paper.ink" },
      when: { size: { small: { text: "label", textWeight: "bold" } } },
    },
    line: {
      base: { text: "label", color: "paper.inkMuted", marginTop: 0.5 },
      when: {
        size: { small: { text: "meta", marginTop: 0 } },
        line: { late: { color: "paper.stampRust", textWeight: "bold" } },
      },
    },
    fold: {
      base: { position: "absolute", right: 0, bottom: 0, width: 5, height: 5 },
      when: { size: { small: { width: 3, height: 3 } } },
    },
    foldFace: {
      base: { fill: "paper.sheetFold" },
      when: {
        paper: {
          sheet: { fill: "paper.sheetFold" },
          yellow: { fill: "paper.yellowFold" },
          peach: { fill: "paper.peachFold" },
        },
      },
    },
    clip: {
      base: {
        position: "absolute",
        top: 0,
        right: 5,
        raise: 2,
        width: 4,
        height: 8,
        rotate: "clip",
      },
    },
    clipWire: { base: { stroke: "paper.wire" } },
  },
});
export type NoteLook = typeof noteLook;
