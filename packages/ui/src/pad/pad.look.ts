import { look } from "../look/look";

/**
 * A pad of yellow paper, bound along its top: a page of things to do, a line
 * each, with a box in the margin.
 */
export const padLook = look({
  name: "pad",
  variants: {
    line: ["late"],
    state: ["done"],
    at: ["current"],
  },
  parts: {
    frame: { base: { width: "full", paddingBottom: 2 } },
    far: {
      base: {
        position: "absolute",
        left: 2,
        right: 2,
        bottom: 0,
        height: 6,
        borderRadius: "group",
        backgroundColor: "paper.yellowUnderFar",
      },
    },
    under: {
      base: {
        position: "absolute",
        left: 1,
        right: 1,
        bottom: 1,
        height: 6,
        borderRadius: "group",
        backgroundColor: "paper.yellowUnder",
      },
    },
    card: {
      base: {
        width: "full",
        borderRadius: "group",
        overflow: "hidden",
        paper: "yellow",
      },
    },
    band: {
      base: {
        height: 7,
        paddingLeft: 3,
        paddingRight: 3,
        paper: "coral",
      },
    },
    // Laid over its box, as a ticket's line to tear is: a browser gives a
    // drawing a height of its own.
    seam: { base: { flex: 1 } },
    stitch: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
    },
    thread: { base: { stroke: "paper.sheetFold" } },
    page: { base: { width: "full", paddingBottom: 3 } },
    margin: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 12,
        width: 1,
        borderLeftWidth: "hair",
        borderRightWidth: "hair",
        borderColor: "paper.margin",
      },
    },
    heading: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingLeft: 16,
        paddingRight: 4,
        paddingVertical: 1.5,
        marginTop: 2.5,
      },
    },
    headingWord: {
      base: { text: "heading", color: "paper.ink" },
      when: { line: { late: { color: "paper.stampRust" } } },
    },
    headingCount: { base: { text: "label", color: "paper.inkMuted" } },
    row: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        minHeight: 14,
        borderBottomWidth: "hair",
        borderColor: "paper.ruled",
      },
      when: { at: { current: { backgroundColor: "paper.yellowFold" } } },
    },
    box: { base: { width: 12, alignItems: "center" } },
    words: {
      base: { flex: 1, paddingVertical: 2.5, paddingLeft: 4, paddingRight: 4 },
    },
    title: {
      base: { text: "title", textWeight: "bold", color: "paper.ink" },
      when: {
        state: {
          done: {
            color: "paper.inkMuted",
            textDecorationLine: "line-through",
          },
        },
      },
    },
    when: {
      base: { text: "label", color: "paper.inkMuted", marginTop: 0.5 },
      when: {
        line: { late: { color: "paper.stampRust", textWeight: "bold" } },
        at: { current: { color: "paper.ink" } },
      },
    },
    more: {
      base: {
        text: "label",
        textWeight: "bold",
        color: "paper.stampRust",
        paddingLeft: 16,
        paddingVertical: 3,
      },
    },
  },
});
export type PadLook = typeof padLook;
