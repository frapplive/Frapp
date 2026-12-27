import { look } from "../look/look";
import { plateInk } from "../stands-on/plate-ink";

/** Under the finger or the pointer's press, and while what it opens is open. */
const PRESSED = {
  // Its symbol comes up to full ink with the fill under it.
  quiet: { backgroundColor: "fillActive", color: "text" },
  plain: { backgroundColor: "fillActive" },
  filled: { backgroundColor: "fillControlPressed" },
  paper: { backgroundColor: plateInk("day", "under") },
  card: { backgroundColor: plateInk("rest", "under") },
} as const;

/** The symbol is in the color of its frame. */
export const iconButtonLook = look({
  name: "icon-button",
  variants: {
    size: ["small", "large"],
    surface: ["filled", "glass", "paper", "card"],
    ink: ["on", "off"],
    floor: ["house"],
    // In the corner of a rounded box, whose corner it follows (#7599).
    corner: ["flush"],
    hover: ["quiet", "plain", "filled", "paper", "card"],
    press: ["quiet", "plain", "filled", "paper", "card"],
    open: ["quiet", "plain", "filled", "paper", "card"],
  },
  parts: {
    frame: {
      base: {
        width: "control",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "button",
        color: "textMuted",
      },
      when: {
        size: {
          small: { width: "controlSmall", height: "controlSmall" },
          large: { width: "controlLarge", height: "controlLarge" },
        },
        surface: {
          filled: { backgroundColor: "fillControl", color: "text" },
          glass: { color: "text" },
          paper: { color: plateInk("day", "words") },
          card: { color: plateInk("rest", "words") },
        },
        ink: {
          on: { color: "accent.text" },
          off: { color: "textOff" },
        },
        floor: {
          house: {
            borderWidth: "line",
            borderColor: "controlEdge",
            backgroundColor: "onHouseButton",
          },
        },
        corner: { flush: { borderRadius: "send" } },
        hover: {
          ...PRESSED,
          quiet: { backgroundColor: "fillHover", color: "text" },
          plain: { backgroundColor: "fillHover" },
          filled: { backgroundColor: "fillControlHover" },
        },
        press: PRESSED,
        open: PRESSED,
      },
    },
  },
});
export type IconButtonLook = typeof iconButtonLook;
