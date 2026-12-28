import { look } from "../look/look";

/** Frapp's crest and its name side by side, on the first pages. */
export const frappLockupLook = look({
  name: "frapp-lockup",
  variants: { by: ["touch"], size: ["large"] },
  parts: {
    frame: {
      base: { flexDirection: "row", alignItems: "center", gap: 2 },
      when: { size: { large: { gap: 2.5 } } },
    },
    mark: {
      base: { width: "controlSmall", height: "controlSmall" },
      when: {
        by: { touch: { width: 6, height: 7 } },
        size: { large: { width: "control", height: "control" } },
      },
    },
    name: {
      base: { text: "heading", textWeight: "bold", color: "text" },
      when: { size: { large: { text: "display", textWeight: "bold" } } },
    },
  },
});
export type FrappLockupLook = typeof frappLockupLook;
