import { look } from "../look/look";

/** Under the finger, or the pointer's press. */
const PRESSED = {
  main: { backgroundColor: "mainButtonPressed" },
  accent: { backgroundColor: "accent.hover" },
  danger: { backgroundColor: "badPressed" },
  quiet: { backgroundColor: "fillControlPressed" },
  plain: { backgroundColor: "fillActive" },
} as const;

/**
 * A button. The one filled in is what a surface is for; every other is on the
 * one control fill, with no edge, and says what it is in the color of its
 * words. One that is held back changes color, never its size or its place, and
 * its words can still be read.
 */
export const buttonLook = look({
  name: "button",
  variants: {
    size: ["small", "folded", "large", "stage", "answer"],
    kind: [
      "main",
      "accent",
      "danger",
      "quietOn",
      "quietOk",
      "quietDanger",
      "plain",
    ],
    held: ["filled", "quiet", "plain"],
    floor: ["house"],
    bar: ["own"],
    hover: ["main", "accent", "danger", "quiet", "plain"],
    press: ["main", "accent", "danger", "quiet", "plain"],
    open: ["quiet", "plain"],
  },
  parts: {
    frame: {
      base: {
        height: "control",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 1.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "button",
        backgroundColor: "fillControl",
        color: "text",
      },
      when: {
        size: {
          small: { height: "controlSmall", paddingLeft: 3, paddingRight: 3 },
          // In a tight header: its symbol alone.
          folded: {
            width: "controlSmall",
            height: "controlSmall",
            paddingLeft: 0,
            paddingRight: 0,
          },
          large: { height: "controlLarge", paddingLeft: 5, paddingRight: 5 },
          stage: { height: "barRow", paddingLeft: 5, paddingRight: 5 },
          answer: { height: "barRow", paddingLeft: 2, paddingRight: 2 },
        },
        kind: {
          main: { backgroundColor: "mainButton", color: "onMainButton" },
          accent: {
            backgroundColor: "accent.primary",
            color: "accent.onPrimary",
          },
          danger: { backgroundColor: "bad", color: "onBad" },
          quietOn: { backgroundColor: "accent.subtleBg", color: "accent.text" },
          quietOk: { backgroundColor: "okWash", color: "ok" },
          quietDanger: { color: "bad" },
          plain: { backgroundColor: "clear", color: "textMuted" },
        },
        held: {
          filled: { backgroundColor: "mainButtonOff", color: "onMainButton" },
          quiet: { backgroundColor: "fillControl", color: "textFaint" },
          plain: { backgroundColor: "clear", color: "textFaint" },
        },
        floor: {
          house: {
            borderWidth: "line",
            borderColor: "controlEdge",
            backgroundColor: "onHouseButton",
          },
        },
        bar: { own: { height: "barControl" } },
        hover: {
          main: { backgroundColor: "mainButtonHover" },
          accent: { backgroundColor: "accent.hover" },
          danger: { backgroundColor: "badHover" },
          quiet: { backgroundColor: "fillControlHover" },
          plain: { backgroundColor: "fillHover", color: "text" },
        },
        press: PRESSED,
        open: { quiet: PRESSED.quiet, plain: PRESSED.plain },
      },
    },
    // In the color of its frame.
    label: {
      base: { text: "label", textWeight: "bold", flexShrink: 1 },
      when: {
        size: {
          large: { text: "body", textWeight: "bold" },
          stage: { text: "title", textWeight: "bold" },
          answer: { text: "title", textWeight: "bold" },
        },
      },
    },
    count: {
      base: { text: "label", textWeight: "bold" },
      when: {
        size: {
          large: { text: "body", textWeight: "bold" },
          stage: { text: "title", textWeight: "bold" },
          answer: { text: "title", textWeight: "bold" },
        },
      },
    },
  },
});
export type ButtonLook = typeof buttonLook;
