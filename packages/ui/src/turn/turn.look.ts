import { look } from "../look/look";

/**
 * One turn with Frapp Intelligence, which is set out as a page to read and not
 * as two people texting: what was asked in a round, dark bubble on the right,
 * what Frapp read as steps down a line, where it found it, and what it offers
 * to make, inside Frapp's own gold until someone says yes.
 */
export const turnLook = look({
  name: "turn",
  variants: {
    step: ["last"],
    read: ["failed"],
  },
  parts: {
    asked: {
      base: { width: "full", alignItems: "flex-end", paddingLeft: 16, gap: 1 },
    },
    bubble: {
      base: {
        maxWidth: "full",
        paddingVertical: 3,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "pane",
        backgroundColor: "held",
      },
    },
    question: {
      base: { text: "title", textWeight: "regular", color: "text" },
    },
    // What it read.
    step: {
      base: { width: "full", flexDirection: "row", gap: 3, minHeight: 10 },
      when: { step: { last: { minHeight: 6 } } },
    },
    rail: { base: { width: 6, alignItems: "center", gap: 1 } },
    line: { base: { width: 0.5, flex: 1, backgroundColor: "lineStrong" } },
    stepWords: {
      base: { flex: 1, text: "body", textWeight: "medium", color: "text" },
      when: { read: { failed: { color: "textMuted" } } },
    },
    // Where it found it.
    source: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: 12,
        paddingVertical: 1.5,
        paddingLeft: 2.5,
        paddingRight: 3,
        borderRadius: "tile",
        backgroundColor: "fillControl",
      },
    },
    sourceWords: { base: { flex: 1 } },
    sourceName: { base: { text: "label", textWeight: "bold", color: "text" } },
    sourceKind: { base: { text: "meta", color: "textMuted" } },
    sourceDay: { base: { text: "meta", color: "textMuted" } },
    // What it offers to make, and once it is made.
    offer: {
      base: {
        width: "full",
        paddingVertical: 1,
        paddingLeft: 1,
        paddingRight: 1,
        borderWidth: "hair",
        borderColor: "houseGoldEdge",
        borderRadius: "pane",
        shadow: "offerGlow",
      },
    },
    done: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        minHeight: 6,
      },
    },
    doneWords: {
      base: {
        flexShrink: 1,
        text: "bodyLarge",
        textWeight: "medium",
        color: "text",
      },
    },
  },
});
export type TurnLook = typeof turnLook;
