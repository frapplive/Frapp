import { look } from "../look/look";

/** Whether something is being recorded now: red, grey while paused, amber
 * while it still has to be sent. */
export const liveDotLook = look({
  name: "live-dot",
  variants: { tone: ["live", "paused", "kept"] },
  parts: {
    dot: {
      base: { width: "liveDot", height: "liveDot", borderRadius: "full" },
      when: {
        tone: {
          live: { backgroundColor: "bad" },
          paused: { backgroundColor: "textMuted" },
          kept: { backgroundColor: "warn" },
        },
      },
    },
  },
});
export type LiveDotLook = typeof liveDotLook;
