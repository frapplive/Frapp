import { look } from "../look/look";
import { plateInk } from "../stands-on/plate-ink";

/**
 * A fact as a small symbol: quiet ink, no edge and no chevron, so it never
 * reads as something to press and change.
 */
export const wordMarkLook = look({
  name: "word-mark",
  variants: {
    shape: ["round", "worded"],
    tone: ["quiet", "gold"],
    // On a plate, in its ink.
    side: ["rest", "night", "day"],
  },
  parts: {
    mark: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        borderRadius: "full",
      },
      when: {
        shape: {
          round: {
            width: "statusButton",
            height: "statusButton",
            justifyContent: "center",
          },
          worded: {
            minHeight: "statusButton",
            paddingLeft: 1,
            paddingRight: 1,
          },
        },
      },
    },
    ink: {
      base: { color: "textFaint" },
      when: {
        tone: {
          quiet: { color: "textMuted" },
          // Frapp speaking.
          gold: { color: "houseGold" },
        },
        side: {
          rest: { color: plateInk("rest", "quiet") },
          night: { color: plateInk("night", "quiet") },
          day: { color: plateInk("day", "quiet") },
        },
      },
    },
    label: {
      base: { text: "label", color: "textMuted" },
      when: { tone: { gold: { color: "houseGold" } } },
    },
  },
});
export type WordMarkLook = typeof wordMarkLook;
