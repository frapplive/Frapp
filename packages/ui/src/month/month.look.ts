import { look } from "../look/look";

/** A month to pick a day from: its name between its arrows, and six weeks. */
export const monthLook = look({
  name: "month",
  variants: {
    is: ["outside", "off", "picked", "today"],
    hover: ["plain"],
  },
  parts: {
    head: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        paddingLeft: 2,
      },
    },
    name: {
      base: {
        flex: 1,
        text: "label",
        textWeight: "semibold",
        color: "text",
      },
    },
    week: { base: { flexDirection: "row" } },
    weekday: {
      base: {
        width: "control",
        height: "controlSmall",
        alignItems: "center",
        justifyContent: "center",
      },
    },
    letter: {
      base: { text: "small", textWeight: "semibold", color: "textFaint" },
    },
    day: {
      base: {
        width: "control",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        color: "text",
      },
      when: {
        is: {
          // It can still be picked, so it is quieter and readable (#6676).
          outside: { color: "textFaint" },
          off: { color: "textOff" },
          picked: { backgroundColor: "held" },
          // The chapter's color, as in Calendar's own month.
          today: {
            backgroundColor: "accent.primary",
            color: "accent.onPrimary",
          },
        },
        hover: { plain: { backgroundColor: "fillHover" } },
      },
    },
    // In the color of its day.
    number: { base: { text: "meta", textWeight: "semibold" } },
  },
});
export type MonthLook = typeof monthLook;
