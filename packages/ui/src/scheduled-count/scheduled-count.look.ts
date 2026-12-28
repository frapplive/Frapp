import { look } from "../look/look";

/**
 * How many messages someone has scheduled here and when the next goes, over
 * the box. A press opens the list.
 */
export const scheduledCountLook = look({
  name: "scheduled-count",
  variants: { by: ["touch"], mark: ["bad"], hover: ["words"], press: ["down"] },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        color: "textMuted",
      },
      when: {
        // The whole width of the bar, its words level with what is written.
        by: { touch: { gap: 2.5, minHeight: "touch" } },
        hover: { words: { color: "text" } },
        press: { down: { backgroundColor: "fillActive" } },
      },
    },
    /** The mark is what is red: small red words don't read on glass. */
    mark: {
      base: { color: "textMuted" },
      when: { mark: { bad: { color: "bad" } } },
    },
    words: {
      base: { flexShrink: 1, text: "meta" },
      when: { by: { touch: { flex: 1, color: "text" } } },
    },
  },
});
export type ScheduledCountLook = typeof scheduledCountLook;
