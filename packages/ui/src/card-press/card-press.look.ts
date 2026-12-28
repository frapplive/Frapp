import { look } from "../look/look";

/**
 * A press all of a card: it draws nothing of its own but the corners of what
 * it lies under, and the ring round the one a page is about.
 */
export const cardPressLook = look({
  name: "card-press",
  variants: {
    corners: ["control", "tile", "chip"],
    ring: ["current", "picked"],
    hover: ["fill"],
    press: ["down"],
  },
  parts: {
    frame: {
      base: { borderRadius: "group" },
      when: {
        corners: {
          control: { borderRadius: "control" },
          tile: { borderRadius: "tile" },
          chip: { borderRadius: "chip" },
        },
        ring: {
          current: { ring: "text" },
          picked: { ring: "event.amber" },
        },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { down: { opacity: "pressed" } },
      },
    },
  },
});
export type CardPressLook = typeof cardPressLook;
