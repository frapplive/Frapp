import { look } from "../look/look";

/**
 * What else there is to say of a task or an event on its card: a sign and a
 * few words each, side by side until they need another line.
 */
export const detailLook = look({
  name: "detail",
  variants: { read: ["long"], on: ["ticket"] },
  parts: {
    row: {
      base: {
        width: "full",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 1.5,
        marginTop: 1.5,
      },
    },
    item: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        paddingRight: 2,
        color: "paper.inkLightMuted",
      },
      // More than a line of it: the sign stands beside the first.
      when: { read: { long: { width: "full", alignItems: "flex-start" } } },
    },
    // What it says, beside its sign. Each piece takes a line of its own where
    // they don't all fit on one.
    said: {
      base: {
        flexShrink: 1,
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 1.5,
      },
    },
    words: {
      base: {
        flexShrink: 1,
        text: "label",
        textWeight: "medium",
        color: "paper.inkLightMuted",
      },
      // Some of a ticket's colors are too light, even dark, for quiet words.
      when: { on: { ticket: { color: "paper.inkLight" } } },
    },
    was: {
      base: {
        flexShrink: 1,
        text: "label",
        color: "paper.inkLightMuted",
        textDecorationLine: "line-through",
      },
      when: { on: { ticket: { color: "paper.inkLight" } } },
    },
    now: {
      base: {
        flexShrink: 1,
        text: "label",
        textWeight: "bold",
        color: "paper.inkGreenLight",
      },
    },
  },
});
export type DetailLook = typeof detailLook;
