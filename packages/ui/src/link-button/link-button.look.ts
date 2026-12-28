import { look } from "../look/look";

export const linkButtonLook = look({
  name: "link-button",
  variants: {
    size: ["meta"],
    ink: ["quiet", "words", "off"],
    /** Underlined at rest, where nothing else says it is a press. */
    line: ["under"],
    hover: ["quiet", "line", "under"],
    press: ["down"],
  },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 0.5,
        flexShrink: 1,
        borderRadius: "chip",
        color: "accent.text",
      },
      when: {
        ink: {
          quiet: { color: "textMuted" },
          words: { color: "text" },
          off: { color: "textOff" },
        },
        line: { under: { textDecorationLine: "underline" } },
        hover: {
          quiet: { color: "text" },
          line: { textDecorationLine: "underline" },
          under: { color: "textMuted" },
        },
        press: { down: { opacity: "pressed" } },
      },
    },
    // In the color of its frame.
    label: {
      base: { text: "label", textWeight: "semibold", flexShrink: 1 },
      when: { size: { meta: { text: "meta", textWeight: "semibold" } } },
    },
  },
});
export type LinkButtonLook = typeof linkButtonLook;
