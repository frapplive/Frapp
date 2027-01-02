import { look } from "../look/look";

/** What a share means, in the one color it is drawn in. */
const IN_EACH_TONE = {
  others: { backgroundColor: "controlMark" },
  good: { backgroundColor: "ok" },
  late: { backgroundColor: "warn" },
  chapter: { backgroundColor: "accent.primary" },
  frapp: { backgroundColor: "houseGold" },
} as const;

/** How far along something is: a bar, a bar in steps, or a ring. */
export const progressLook = look({
  name: "progress",
  variants: {
    tone: ["others", "good", "late", "chapter", "frapp"],
    on: ["photo"],
    step: ["done"],
  },
  parts: {
    bar: {
      base: {
        flexDirection: "row",
        height: 1,
        // Between a first share and a second.
        gap: 0.5,
        overflow: "hidden",
        borderRadius: "bar",
        backgroundColor: "fillActive",
      },
    },
    fill: {
      base: { height: "full", borderRadius: "bar", backgroundColor: "text" },
      when: { tone: IN_EACH_TONE },
    },
    steps: { base: { flexDirection: "row", gap: 1 } },
    step: {
      base: {
        flex: 1,
        height: "stepDashHeight",
        borderRadius: "full",
        backgroundColor: "lineStrong",
      },
      when: { step: { done: { backgroundColor: "ok" } } },
    },
    track: {
      base: { stroke: "lineStrong" },
      when: { on: { photo: { stroke: "textOff" } } },
    },
    drawn: { base: { stroke: "text" } },
  },
});
export type ProgressLook = typeof progressLook;
