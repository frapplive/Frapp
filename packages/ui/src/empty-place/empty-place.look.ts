import { look } from "../look/look";

export const emptyPlaceLook = look({
  name: "empty-place",
  variants: { kind: ["row"] },
  parts: {
    frame: {
      base: { alignItems: "center", rowGap: 4, paddingVertical: 12 },
      when: {
        kind: {
          row: {
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: 3,
            rowGap: 2,
            paddingVertical: 2,
          },
        },
      },
    },
    title: {
      base: {
        maxWidth: "full",
        text: "heading",
        textAlign: "center",
        color: "text",
      },
    },
    /** A row's words. Where there is no room the button goes under them. */
    line: {
      base: { flex: 1, minWidth: "emptyLine", text: "body", color: "text" },
    },
    buttons: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      },
    },
  },
});
export type EmptyPlaceLook = typeof emptyPlaceLook;
