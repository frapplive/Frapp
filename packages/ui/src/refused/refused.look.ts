import { look } from "../look/look";

/** What was refused, under the code it is about. */
export const refusedLook = look({
  name: "refused",
  variants: { at: ["under"] },
  parts: {
    line: {
      base: { text: "meta", color: "bad" },
      when: { at: { under: { textAlign: "center" } } },
    },
  },
});
export type RefusedLook = typeof refusedLook;
