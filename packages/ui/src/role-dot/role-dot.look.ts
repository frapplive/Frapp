import { look } from "../look/look";

/** A role's color, before its name. */
export const roleDotLook = look({
  name: "role-dot",
  variants: { paint: ["none"] },
  parts: {
    dot: {
      base: { width: "dot", height: "dot", borderRadius: "button" },
      when: { paint: { none: { borderWidth: "hair", borderColor: "line" } } },
    },
  },
});
export type RoleDotLook = typeof roleDotLook;
