import { look } from "../look/look";

/**
 * Something that waits on somebody, or that anyone may take, as a note on a
 * slip of paper: a box to tick or what kind of thing it is, what it is, and
 * when. Two stand side by side as squares, one alone is a strip, and the web's
 * sidebar has a small one.
 */
export const noteLook = look({
  name: "note",
  variants: {
    size: ["strip", "square", "small"],
    paper: ["sheet", "yellow", "peach"],
    foot: ["open", "held"],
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
        borderRadius: "group",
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
            borderRadius: "control",
          },
        },
        paper: {
          sheet: { paper: "sheet" },
          yellow: { paper: "yellow" },
          peach: { paper: "peach" },
        },
        // A button along its foot has the whole width under the words, as far
        // in from each edge, where a caller lays its own press over it.
        foot: {
          open: {
            flexDirection: "column",
            alignItems: "flex-start",
            paddingVertical: 3.5,
            paddingRight: 3.5,
          },
          held: {
            flexDirection: "column",
            alignItems: "flex-start",
            paddingVertical: 3.5,
            paddingRight: 3.5,
          },
        },
      },
    },
    lead: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        color: "paper.inkRust",
      },
      // The box's width, so the words of a column of notes line up.
      when: { size: { small: { width: 5 } } },
    },
    words: {
      base: { width: "full" },
      when: {
        size: { strip: { flex: 1 }, small: { flex: 1 } },
        // It pushes the button to the foot, level with the one beside it.
        foot: { open: { flexGrow: 1 }, held: { flexGrow: 1 } },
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
        line: { late: { color: "paper.inkRust", textWeight: "bold" } },
      },
    },
    take: {
      base: {
        width: "full",
        alignItems: "center",
        justifyContent: "center",
        height: 10,
        borderRadius: "control",
        backgroundColor: "paper.ink",
      },
      when: { foot: { held: { opacity: "disabled" } } },
    },
    takeWord: {
      base: { text: "label", textWeight: "bold", color: "paper.inkLight" },
    },
  },
});
export type NoteLook = typeof noteLook;
