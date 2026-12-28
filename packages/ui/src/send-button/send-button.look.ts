import { look } from "../look/look";

/**
 * Send, at the end of any box that is written in. On web it is the main
 * button, concentric with the box it sits flush in. On the phone it stands
 * beside its box, as the bar's own button: round, and in the chapter's color.
 */
export const sendButtonLook = look({
  name: "send-button",
  variants: {
    by: ["touch"],
    held: ["off"],
    hover: ["main"],
    press: ["main", "accent"],
  },
  parts: {
    frame: {
      base: {
        width: "control",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "send",
        backgroundColor: "mainButton",
        color: "onMainButton",
      },
      when: {
        by: {
          touch: {
            width: "barControl",
            height: "barControl",
            borderRadius: "full",
            backgroundColor: "accent.primary",
            color: "accent.onPrimary",
          },
        },
        held: { off: { backgroundColor: "fillControl", color: "textFaint" } },
        hover: { main: { backgroundColor: "mainButtonHover" } },
        press: {
          main: { backgroundColor: "mainButtonPressed" },
          accent: { backgroundColor: "accent.hover" },
        },
      },
    },
    /** Stop's square. */
    stop: {
      base: {
        width: "stopMark",
        height: "stopMark",
        borderRadius: "bar",
        backgroundColor: "onMainButton",
      },
      when: { by: { touch: { backgroundColor: "accent.onPrimary" } } },
    },
  },
});
export type SendButtonLook = typeof sendButtonLook;
