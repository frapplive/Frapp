import { look } from "../look/look";
import { plateInk } from "../stands-on/plate-ink";

const NIGHT = { backgroundColor: "paper.labelTask" } as const;

/** Under the finger, and while its list is open. */
const HELD = {
  filled: { backgroundColor: "fillControlPressed" },
  dashed: { backgroundColor: "fillActive" },
  night: NIGHT,
  day: { borderColor: plateInk("day", "words") },
  dayDashed: { backgroundColor: plateInk("day", "under") },
} as const;

/** The pill a picked value sits on: the quiet button, with a chevron. */
export const pickerPillLook = look({
  name: "picker-pill",
  variants: {
    size: ["chip", "base", "large"],
    // On a plate, a shade of the card in the card's own ink.
    plate: ["rest", "night", "day"],
    // Nothing picked, or a guess: an edge and no fill.
    dash: ["page", "rest", "night", "day"],
    ink: ["empty", "on"],
    edge: ["warn", "wrong"],
    hover: ["filled", "dashed", "night"],
    press: ["filled", "dashed", "night", "day", "dayDashed"],
    open: ["filled", "dashed", "night", "day", "dayDashed"],
  },
  parts: {
    pill: {
      base: {
        // Never past the row or the card it is in: its words end in an
        // ellipsis, and its chevron stays.
        flexShrink: 1,
        maxWidth: "full",
        height: "controlSmall",
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        paddingLeft: 3,
        paddingRight: 2.5,
        borderWidth: "line",
        // Kept clear, so one that is dashed, warned or wrong is no bigger.
        borderColor: "clear",
        borderRadius: "button",
        backgroundColor: "fillControl",
        color: "text",
      },
      when: {
        size: {
          // In a dense row.
          chip: { height: "chip", paddingLeft: 2.5, paddingRight: 2 },
          base: { height: "control", paddingLeft: 4, paddingRight: 3 },
          large: { height: "controlLarge", paddingLeft: 5, paddingRight: 4 },
        },
        plate: {
          rest: {
            backgroundColor: plateInk("rest", "under"),
            color: plateInk("rest", "words"),
          },
          night: {
            backgroundColor: plateInk("night", "under"),
            color: plateInk("night", "words"),
          },
          day: {
            backgroundColor: plateInk("day", "under"),
            color: plateInk("day", "words"),
          },
        },
        dash: {
          page: {
            borderStyle: "dashed",
            borderColor: "controlEdge",
            backgroundColor: "clear",
          },
          rest: {
            borderStyle: "dashed",
            borderColor: plateInk("rest", "quiet"),
            backgroundColor: "clear",
          },
          night: {
            borderStyle: "dashed",
            borderColor: plateInk("night", "quiet"),
            backgroundColor: "clear",
          },
          day: {
            borderStyle: "dashed",
            borderColor: plateInk("day", "quiet"),
            backgroundColor: "clear",
          },
        },
        ink: { empty: { color: "textMuted" }, on: { color: "accent.text" } },
        // As a text field's: the line under it carries the alarm.
        edge: {
          warn: { borderColor: "warnEdge" },
          wrong: { borderColor: "badEdge" },
        },
        hover: {
          filled: { backgroundColor: "fillControlHover" },
          dashed: { backgroundColor: "fillHover" },
          night: NIGHT,
        },
        press: HELD,
        open: HELD,
      },
    },
    // In the color of its pill.
    words: {
      base: { text: "label", textWeight: "bold", flexShrink: 1 },
      when: {
        size: {
          chip: { text: "meta", textWeight: "bold" },
          large: { text: "body", textWeight: "bold" },
        },
      },
    },
    chevron: {
      base: { color: "textMuted" },
      when: {
        plate: {
          rest: { color: plateInk("rest", "quiet") },
          night: { color: plateInk("night", "quiet") },
          day: { color: plateInk("day", "quiet") },
        },
      },
    },
  },
});
export type PickerPillLook = typeof pickerPillLook;
