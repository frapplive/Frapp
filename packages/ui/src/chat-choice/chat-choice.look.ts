import { look } from "../look/look";

/** What a card in a conversation is answered with, one row each. */
export const chatChoiceLook = look({
  name: "chat-choice",
  variants: {
    held: ["yes"],
    // Taken by someone else, or over: there is nothing left to take.
    gone: ["yes"],
    // All the room there is, unless its tick follows it.
    fills: ["yes"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    /** The rows touch, so this gives back the room each keeps for its press. */
    all: { base: { paddingVertical: 1.5 } },
    /**
     * Pulled out by a margin as wide as its padding, so its words line up with
     * the card's title while a press has room to show. The fill is see-through,
     * so the bar's track still shows.
     */
    row: {
      base: {
        alignSelf: "stretch",
        gap: 1,
        paddingVertical: 1,
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "chip",
      },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    line: {
      base: { flexDirection: "row", alignItems: "flex-start", gap: 2.5 },
    },
    /** As tall as a line of the words, so what it holds centers on the first. */
    mark: { base: { justifyContent: "center", height: "line.label" } },
    named: { base: { flex: 1, flexDirection: "row", gap: 1.5 } },
    label: {
      base: { flexShrink: 1, text: "label", color: "text" },
      when: {
        fills: { yes: { flex: 1 } },
        held: { yes: { textWeight: "semibold" } },
        gone: { yes: { color: "textFaint" } },
      },
    },
    count: { base: { text: "label", color: "textMuted" } },
    /** Who holds it, under the row. */
    names: { base: { paddingBottom: 1, text: "meta", color: "textMuted" } },
  },
});
export type ChatChoiceLook = typeof chatChoiceLook;
