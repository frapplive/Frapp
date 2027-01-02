import { look } from "../look/look";

/**
 * Its words can stand straight on the wash at the top of a phone's screen, so
 * the quiet ones are muted, never faint, which measures under 4.5:1 there
 * (`contrast-pairs.ts`).
 */
export const sectionHeaderLook = look({
  name: "section-header",
  variants: { size: ["label"], tone: ["warn"] },
  parts: {
    frame: {
      base: {
        minHeight: "controlSmall",
        flexDirection: "row",
        // An action with no room beside the title goes under it, whole.
        flexWrap: "wrap",
        alignItems: "center",
        gap: 2,
      },
    },
    /** All but the action, which stays on one line. */
    head: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        flexShrink: 1,
        gap: 2,
      },
    },
    /** The title, and the arrow of one that folds. */
    name: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        flexShrink: 1,
        gap: 1,
        color: "textMuted",
      },
    },
    title: {
      base: {
        flexShrink: 1,
        text: "title",
        textWeight: "bold",
        color: "text",
      },
      when: {
        size: {
          label: { text: "label", textWeight: "semibold", color: "textMuted" },
        },
      },
    },
    count: {
      base: { flexShrink: 1, text: "label", color: "textMuted" },
      when: { tone: { warn: { color: "warn" } } },
    },
  },
});
export type SectionHeaderLook = typeof sectionHeaderLook;
