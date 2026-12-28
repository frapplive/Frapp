import { look } from "../look/look";

/** One color to pick: a dot of it, and a ring round the picked one. */
export const swatchLook = look({
  name: "swatch",
  variants: {
    size: ["cell", "control", "share"],
    /** The color stands clear of the dot's edge. */
    inset: ["paint"],
    ring: ["off", "on", "dark", "filled"],
    edge: ["line"],
    ink: ["dark"],
  },
  parts: {
    frame: {
      base: { flexDirection: "row", borderRadius: "full" },
      when: {
        size: {
          cell: { width: "full", aspectRatio: 1 },
          control: { width: "controlLarge", height: "controlLarge" },
          // As wide as eight of them leave it on the narrowest phone, so the
          // ring never reaches the next one.
          share: {
            width: "full",
            maxWidth: 10,
            maxHeight: 10,
            aspectRatio: 1,
          },
        },
        inset: {
          paint: { paddingVertical: 0.5, paddingLeft: 0.5, paddingRight: 0.5 },
        },
        ring: {
          off: { borderWidth: "pen", borderColor: "clear" },
          on: { borderWidth: "pen", borderColor: "text" },
          dark: {
            borderWidth: "pen",
            borderColor: "text",
            backgroundColor: "ground",
          },
          // The frame's own fill, showing past the color.
          filled: { backgroundColor: "text" },
        },
      },
    },
    paint: {
      base: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
      },
      when: {
        edge: { line: { borderWidth: "hair", borderColor: "controlEdge" } },
      },
    },
    check: {
      base: { color: "text" },
      when: { ink: { dark: { color: "ground" } } },
    },
  },
});
export type SwatchLook = typeof swatchLook;
