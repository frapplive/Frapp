import { look } from "../look/look";

/**
 * Frapp's crest in Frapp's own gold, with light behind it while it is awake:
 * beside what it is doing, under what it said, and large over the greeting.
 */
export const crestLook = look({
  name: "crest",
  variants: {
    size: ["end", "large"],
  },
  parts: {
    // The light is laid out round the crest's middle and takes no room.
    frame: {
      base: {
        width: 6,
        height: 6,
        alignItems: "center",
        justifyContent: "center",
      },
      when: {
        size: {
          end: { width: "chip", height: "chip" },
          large: { width: 14, height: 14 },
        },
      },
    },
    light: {
      base: { position: "absolute", width: "crestGlow", height: "crestGlow" },
      when: {
        size: { large: { width: "crestGlowLarge", height: "crestGlowLarge" } },
      },
    },
    fade: { base: { width: "full", height: "full" } },
    mark: {
      base: { width: 5, height: 5 },
      when: {
        size: {
          end: { width: "chip", height: "chip" },
          large: { width: 14, height: 14 },
        },
      },
    },
    shape: { base: { fill: "houseGold" } },
  },
});
export type CrestLook = typeof crestLook;
