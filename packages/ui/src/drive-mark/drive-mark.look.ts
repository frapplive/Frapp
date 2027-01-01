import { look } from "../look/look";

/** What each state is drawn in, on the symbol and in its own line. */
const STATE_INK = {
  current: { color: "ok" },
  copying: { color: "warn" },
  lost: { color: "bad" },
  stopped: { color: "bad" },
} as const;

/** The Drive symbol, with how its copy stands on the corner. */
export const driveMarkLook = look({
  name: "drive-mark",
  variants: { by: ["touch"], state: ["current", "copying", "lost", "stopped"] },
  parts: {
    frame: {
      base: { width: "icon", height: "icon" },
      when: {
        state: STATE_INK,
      },
    },
    /** The state in words, where a press opens it. */
    line: {
      base: { text: "label", textWeight: "semibold" },
      when: { state: STATE_INK },
    },
    mark: { base: { position: "absolute", top: 0, left: 0 } },
    /** The clear space round the disc, in the ground's own color. Web cuts it
     * out instead, so what is behind its button shows through. */
    gap: { base: { fill: "ground" } },
    disc: {
      base: { fill: "ok" },
      when: {
        state: {
          copying: { fill: "warn" },
          lost: { fill: "bad" },
          stopped: { fill: "bad" },
        },
      },
    },
    sign: {
      base: { stroke: "pane" },
      when: { by: { touch: { stroke: "ground" } } },
    },
  },
});
export type DriveMarkLook = typeof driveMarkLook;
