import { look } from "../look/look";

export const emptyLineLook = look({
  name: "empty-line",
  variants: {},
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 2,
        paddingVertical: 3.5,
      },
    },
    line: { base: { flexShrink: 1, text: "label", color: "textMuted" } },
  },
});
export type EmptyLineLook = typeof emptyLineLook;
