import { look } from "../look/look";
import { plateInk } from "../stands-on/plate-ink";

/** What someone can't change is a fact: its value in plain words, and a lock. */
export const lockedLook = look({
  name: "locked",
  variants: {
    tone: ["body"],
    // On a plate, in its ink.
    side: ["rest", "night", "day"],
  },
  parts: {
    value: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        flexShrink: 1,
        gap: 1,
      },
    },
    words: {
      base: { text: "label", flexShrink: 1, color: "textMuted" },
      when: {
        tone: { body: { text: "body", color: "text" } },
        side: {
          rest: { text: "body", color: plateInk("rest", "words") },
          night: { text: "body", color: plateInk("night", "words") },
          day: { text: "body", color: plateInk("day", "words") },
        },
      },
    },
    // Beside a heading, over a part of a page.
    viewOnly: { base: { flexDirection: "row", alignItems: "center", gap: 1 } },
    viewWords: { base: { text: "meta", color: "textFaint" } },
  },
});
export type LockedLook = typeof lockedLook;
