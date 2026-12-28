import { inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * A kind of thing on the calendar, to show or to hide: its picture, its name
 * and the dot it has on the days.
 */
export const kindTileLook = look({
  name: "kind-tile",
  variants: {
    by: ["touch"],
    state: ["off"],
    /** The dot's edge, and what fills it while the kind shows. */
    dot: TICKET_COLOURS,
    fill: TICKET_COLOURS,
    hover: ["fill"],
    press: ["fade"],
  },
  parts: {
    frame: {
      base: {
        minHeight: "touch",
        alignItems: "center",
        gap: 1,
        paddingVertical: 2,
        paddingLeft: 0.5,
        paddingRight: 0.5,
        borderRadius: "tile",
      },
      when: {
        // Four to a line.
        by: { touch: { width: "quarter", paddingVertical: 1.5 } },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fade: { opacity: "pressed" } },
      },
    },
    picture: {
      base: { width: "faceLarge", height: "faceLarge" },
      when: { state: { off: { opacity: "disabled" } } },
    },
    name: {
      base: {
        width: "full",
        text: "small",
        textAlign: "center",
        color: "text",
      },
      when: { state: { off: { color: "textMuted" } } },
    },
    dot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        borderWidth: "line",
      },
      when: {
        dot: inEachColour("borderColor", "dot"),
        fill: inEachColour("backgroundColor", "dot"),
      },
    },
  },
});
export type KindTileLook = typeof kindTileLook;
