import { look } from "../look/look";

/** The reactions under a message: a round chip for each emoji, with its count. */
export const reactionChipLook = look({
  name: "reaction-chip",
  variants: {
    // Under the words, or on their bubble's lower corner.
    at: ["under", "bubble"],
    side: ["own"],
    // The viewer's own is among them.
    mine: ["yes"],
    // The last of the row, which adds another: a symbol alone.
    adds: ["yes"],
    hover: ["fill"],
    press: ["fill"],
    // The picker the last one opens is hanging from it.
    open: ["fill"],
  },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 1.5,
      },
      when: {
        at: {
          under: { marginTop: 1.5 },
          // Set in from the corner's curve.
          bubble: { paddingLeft: 2, paddingRight: 2 },
        },
        side: { own: { justifyContent: "flex-end" } },
      },
    },
    /** Under a chip on a bubble, which would show through its tint. */
    base: { base: { borderRadius: "full", backgroundColor: "raised" } },
    chip: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        height: "chip",
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "full",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "fillHover",
      },
      when: {
        mine: {
          yes: {
            borderColor: "accent.border",
            backgroundColor: "accent.subtleBg",
          },
        },
        adds: { yes: { width: "control", justifyContent: "center" } },
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { fill: { backgroundColor: "fillActive" } },
        open: { fill: { backgroundColor: "fillActive" } },
      },
    },
    says: {
      base: { text: "meta", textWeight: "semibold", color: "text" },
      when: { mine: { yes: { color: "accent.text" } } },
    },
  },
});
export type ReactionChipLook = typeof reactionChipLook;
