import { look } from "../look/look";

const HELD = { backgroundColor: "fillActive" } as const;

/** The emoji picker's own parts: its lines, the tones and the sections. */
export const emojiGridLook = look({
  name: "emoji-grid",
  variants: {
    // Under a finger, in a sheet: as wide as the screen, and as tall as a touch.
    by: ["touch"],
    // The tone they wear.
    picked: ["yes"],
    hover: ["fill"],
    lit: ["fill"],
    press: ["fill"],
  },
  parts: {
    // Over a section's lines, and over the list while it scrolls. Its height
    // is `EMOJI_NAME_HEIGHT`.
    name: {
      base: {
        paddingTop: 2,
        paddingBottom: 1,
        paddingLeft: 1,
        paddingRight: 1,
        backgroundColor: "float",
        text: "caption",
        color: "textFaint",
      },
      when: {
        by: {
          touch: {
            paddingLeft: "screenInset",
            paddingRight: "screenInset",
            backgroundColor: "raised",
          },
        },
      },
    },
    line: {
      base: { flexDirection: "row" },
      when: {
        by: {
          touch: { paddingLeft: "screenInset", paddingRight: "screenInset" },
        },
      },
    },
    // An even share of the line each.
    cell: {
      base: {
        flex: 1,
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "tile",
      },
      when: {
        by: { touch: { height: "controlLarge", borderRadius: "control" } },
        picked: { yes: HELD },
        hover: { fill: HELD },
        lit: { fill: HELD },
        press: { fill: HELD },
      },
    },
    // What a short line's end is made of.
    gap: { base: { flex: 1 } },
    emoji: { base: { text: "title", color: "text" } },
    // The six tones in a row, while one is chosen.
    tones: {
      base: {
        flexDirection: "row",
        paddingLeft: 3,
        paddingRight: 3,
        paddingBottom: 2,
      },
      when: {
        by: {
          touch: {
            paddingLeft: "screenInset",
            paddingRight: "screenInset",
            paddingBottom: 1,
          },
        },
      },
    },
    // Where the list would be, when nothing matches.
    none: {
      base: { flex: 1, alignItems: "center", justifyContent: "center" },
    },
    noneSays: { base: { text: "meta", color: "textMuted" } },
    // The emoji the pointer or the arrows are on, by name.
    hand: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        height: "control",
        paddingLeft: 4,
        paddingRight: 4,
        borderTopWidth: "hair",
        borderColor: "line",
      },
    },
    handName: { base: { flexShrink: 1, text: "meta", color: "textMuted" } },
    // A symbol for each section, along the foot.
    sections: {
      base: {
        flexDirection: "row",
        paddingTop: 1,
        paddingBottom: 1,
        paddingLeft: 2,
        paddingRight: 2,
        borderTopWidth: "hair",
        borderColor: "line",
      },
      // What is under it is the sheet's own room.
      when: { by: { touch: { paddingBottom: 0 } } },
    },
    // An even share each, so all ten fit the smallest phone.
    section: { base: { flex: 1, alignItems: "center" } },
  },
});
export type EmojiGridLook = typeof emojiGridLook;
