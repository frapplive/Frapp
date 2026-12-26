import { look } from "../look/look";

/**
 * A few numbers side by side, ruled apart: your points, service hours and
 * study hours. Each opens the page it is from.
 */
export const figuresLook = look({
  name: "figures",
  variants: { place: ["next"] },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        borderRadius: "pane",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "pane",
        overflow: "hidden",
      },
    },
    cell: {
      base: {
        width: "full",
        alignItems: "center",
        paddingVertical: 3,
        paddingLeft: 1,
        paddingRight: 1,
      },
      when: {
        place: { next: { borderLeftWidth: "hair", borderColor: "line" } },
      },
    },
    figure: { base: { text: "heading", textWeight: "bold", color: "text" } },
    label: { base: { text: "label", color: "textMuted", textAlign: "center" } },
  },
});
export type FiguresLook = typeof figuresLook;
