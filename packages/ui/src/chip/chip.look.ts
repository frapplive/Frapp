import { look } from "../look/look";

/**
 * A chip. What states a fact is squared, with a faint edge; what someone can
 * press is a control, on the one control fill with no edge, and what they
 * picked is a pill.
 */
export const chipLook = look({
  name: "chip",
  variants: {
    kind: ["toggle", "pill"],
    // A finger's control stands taller than a pointer's, and is round.
    hand: ["finger"],
    // Before a cross, which has room of its own.
    end: ["cross"],
    tone: ["on", "held", "wrong"],
    hover: ["control"],
    press: ["control"],
  },
  parts: {
    frame: {
      base: {
        maxWidth: "full",
        height: "chip",
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        paddingLeft: 2.5,
        paddingRight: 2.5,
        borderWidth: "line",
        borderColor: "lineStrong",
        borderRadius: "chip",
      },
      when: {
        kind: {
          toggle: { borderColor: "clear", backgroundColor: "fillControl" },
          pill: {
            borderColor: "clear",
            borderRadius: "full",
            backgroundColor: "fillControl",
          },
        },
        hand: {
          finger: {
            height: "controlSmall",
            paddingLeft: 3,
            paddingRight: 3,
            borderRadius: "full",
          },
        },
        end: { cross: { paddingRight: 1.5 } },
        tone: {
          on: {
            borderColor: "accent.border",
            backgroundColor: "accent.subtleBg",
          },
          held: { backgroundColor: "accent.subtleBg" },
          wrong: { borderColor: "bad" },
        },
        hover: { control: { backgroundColor: "fillControlHover" } },
        press: { control: { backgroundColor: "fillControlPressed" } },
      },
    },
    // What the value is of: a filter's name.
    about: {
      base: { text: "meta", color: "textMuted" },
      when: { hand: { finger: { text: "label", textWeight: "regular" } } },
    },
    label: {
      base: {
        text: "meta",
        textWeight: "semibold",
        flexShrink: 1,
        color: "text",
      },
      when: {
        hand: { finger: { text: "label", textWeight: "semibold" } },
        tone: {
          on: { color: "accent.text" },
          held: { color: "accent.text" },
          wrong: { color: "bad" },
        },
      },
    },
    // How many a long name stands for, which stays when the name is cut.
    count: {
      base: { text: "meta", textWeight: "semibold", color: "text" },
      when: { hand: { finger: { text: "label", textWeight: "semibold" } } },
    },
    offer: {
      base: { text: "meta", textWeight: "semibold", color: "accent.text" },
      when: { hand: { finger: { text: "label", textWeight: "semibold" } } },
    },
    remove: {
      base: {
        width: "icon",
        height: "icon",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        color: "textMuted",
      },
      when: {
        hover: { control: { backgroundColor: "fillActive", color: "text" } },
        press: { control: { backgroundColor: "fillControlPressed" } },
      },
    },
  },
});
export type ChipLook = typeof chipLook;
