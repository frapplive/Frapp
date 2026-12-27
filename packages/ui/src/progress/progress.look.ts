import { look } from "../look/look";

/** What a share means, in the one color it is drawn in. */
const inEachTone = <K extends "backgroundColor" | "stroke">(key: K) => ({
  others: { [key]: "controlMark" },
  good: { [key]: "ok" },
  late: { [key]: "warn" },
  chapter: { [key]: "accent.primary" },
});

/** How far along something is: a bar, a bar in steps, or a ring. */
export const progressLook = look({
  name: "progress",
  variants: {
    tone: ["others", "good", "late", "chapter"],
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
      when: { tone: inEachTone("backgroundColor") },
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
    drawn: {
      base: { stroke: "text" },
      when: { tone: inEachTone("stroke") },
    },
  },
});
export type ProgressLook = typeof progressLook;
