import { look } from "../look/look";

export const errorCardLook = look({
  name: "error-card",
  variants: {},
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 3,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderRadius: "group",
        borderWidth: "line",
        borderColor: "line",
        backgroundColor: "raised",
      },
    },
    words: { base: { flex: 1 } },
    title: { base: { text: "body", textWeight: "medium", color: "text" } },
    line: { base: { text: "meta", color: "textMuted" } },
  },
});
export type ErrorCardLook = typeof errorCardLook;
