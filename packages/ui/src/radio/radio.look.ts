import { look } from "../look/look";

/** A pick made by what it looks like: a picture with its name under it. */
export const radioLook = look({
  name: "radio",
  variants: {
    picked: ["ring", "name"],
  },
  parts: {
    picture: { base: { flex: 1, alignItems: "center", gap: 2 } },
    // Its room is there when it isn't, so a pick moves nothing.
    ring: {
      base: {
        width: "full",
        paddingVertical: 0.5,
        paddingLeft: 0.5,
        paddingRight: 0.5,
        borderWidth: "pen",
        borderColor: "clear",
        borderRadius: "pane",
      },
      when: { picked: { ring: { borderColor: "accent.primary" } } },
    },
    name: {
      base: { text: "label", color: "textMuted" },
      when: {
        picked: { name: { textWeight: "semibold", color: "text" } },
      },
    },
  },
});
export type RadioLook = typeof radioLook;
