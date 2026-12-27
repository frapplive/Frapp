import { look } from "../look/look";

/** How something stands, as a small picture in its color. */
export const statusLook = look({
  name: "status",
  variants: {
    tone: ["good", "late", "bad"],
    size: ["badge", "large"],
  },
  parts: {
    frame: {
      base: { width: "icon", height: "icon" },
      when: {
        size: {
          badge: { width: 3, height: 3 },
          large: { width: "iconLarge", height: "iconLarge" },
        },
      },
    },
    line: {
      base: { stroke: "textFaint" },
      when: {
        tone: {
          good: { stroke: "ok" },
          late: { stroke: "warn" },
          bad: { stroke: "bad" },
        },
      },
    },
  },
});
export type StatusLook = typeof statusLook;
