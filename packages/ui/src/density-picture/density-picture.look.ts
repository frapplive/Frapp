import { look } from "../look/look";

/**
 * An app's window, drawn small: two panes of rows. The room around them and
 * between them is the density's own, which each drawing reads from the
 * theme's sets, so a picture never shows a room its pick doesn't give.
 */
export const densityPictureLook = look({
  name: "density-picture",
  variants: { of: ["name", "words"] },
  parts: {
    page: {
      base: {
        width: "full",
        aspectRatio: 1,
        overflow: "hidden",
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "ground",
      },
    },
    pane: {
      base: {
        flex: 1,
        justifyContent: "center",
        gap: 1.5,
        paddingLeft: 1.5,
        paddingRight: 1.5,
        overflow: "hidden",
        borderRadius: "chip",
        backgroundColor: "raised",
      },
    },
    row: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    face: {
      base: {
        // Two rows fit the smallest phone's picture at its roomiest.
        width: 2,
        height: 2,
        borderRadius: "full",
        backgroundColor: "fillActive",
      },
    },
    lines: { base: { flex: 1, gap: 1 } },
    line: {
      base: { height: 0.5, borderRadius: "bar" },
      when: {
        of: {
          name: { width: 7, backgroundColor: "textMuted" },
          words: { width: "full", backgroundColor: "fillActive" },
        },
      },
    },
  },
});
export type DensityPictureLook = typeof densityPictureLook;
