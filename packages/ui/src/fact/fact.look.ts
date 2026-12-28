import { look } from "../look/look";

/**
 * One fact about a person: its label, then its value beside it. A list of them
 * is your Profile and everyone else's.
 */
export const factLook = look({
  name: "fact",
  variants: {
    // In a box of facts, or straight on a card, at the card's own edge.
    place: ["box", "card"],
    value: ["known", "missing", "link"],
    // A phone with little room gives it to the value.
    size: ["small"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
      },
      when: {
        place: {
          box: {
            minHeight: "row",
            paddingVertical: 1.5,
            paddingLeft: 3.5,
            paddingRight: 3.5,
          },
          card: { minHeight: "controlSmall" },
        },
      },
    },
    /** What a press on all of it is. */
    press: {
      base: {},
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    label: {
      base: { width: "factLabel", text: "label", color: "textMuted" },
      when: { size: { small: { width: "factLabelSmall" } } },
    },
    beside: {
      base: { flex: 1, flexDirection: "row", alignItems: "center", gap: 1.5 },
    },
    value: {
      base: { text: "body", color: "text" },
      when: {
        value: {
          missing: { color: "textMuted" },
          link: { textDecorationLine: "underline" },
        },
      },
    },
  },
});
export type FactLook = typeof factLook;
