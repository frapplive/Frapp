import { look } from "../look/look";

/** The ring something lands with, in the chapter's color, fading out. */
export const landingLook = look({
  name: "landing",
  variants: { around: ["card", "tile"] },
  parts: {
    ring: {
      base: {
        position: "absolute",
        borderWidth: "pen",
        borderColor: "accent.border",
        backgroundColor: "accent.subtleBg",
      },
      when: {
        around: {
          card: { borderRadius: "group" },
          tile: { borderRadius: "tile" },
        },
      },
    },
  },
});
export type LandingLook = typeof landingLook;
