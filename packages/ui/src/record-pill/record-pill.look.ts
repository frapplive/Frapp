import { look } from "../look/look";

/** An event, a task or a document a message links, in its words. */
export const recordPillLook = look({
  name: "record-pill",
  variants: { fill: ["solid"], ink: ["quiet", "late"] },
  parts: {
    frame: {
      run: true,
      base: {
        textWeight: "semibold",
        color: "text",
        backgroundColor: "fillActive",
      },
      when: {
        fill: { solid: { backgroundColor: "raised" } },
        ink: { quiet: { color: "textMuted" } },
      },
    },
    fact: {
      run: true,
      base: { textWeight: "regular", color: "textMuted" },
      when: { ink: { late: { color: "bad" } } },
    },
  },
});
export type RecordPillLook = typeof recordPillLook;
