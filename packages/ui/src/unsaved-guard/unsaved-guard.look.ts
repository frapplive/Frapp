import { look } from "../look/look";

/** "Draft restored", over a form that opened with one in it. */
export const unsavedGuardLook = look({
  name: "unsaved-guard",
  variants: {},
  parts: {
    mark: { base: { flexDirection: "row", alignItems: "center", gap: 2 } },
    words: { base: { text: "meta", color: "textMuted" } },
  },
});
export type UnsavedGuardLook = typeof unsavedGuardLook;
