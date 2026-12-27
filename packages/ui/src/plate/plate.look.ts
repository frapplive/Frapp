import { look } from "../look/look";

/**
 * A thing officers set up, on a card in its own color: its name on the bright
 * end, and what is set about it on the same color in the dark, a row each. It
 * is an event's ticket without the line to tear along. The colors are the
 * chapter's own, so the drawing cuts it from them (`plateOf`).
 */
export const plateLook = look({
  name: "plate",
  variants: {
    ink: ["dark", "light"],
    field: ["name"],
    end: ["value", "control"],
  },
  parts: {
    frame: { base: { width: "full", borderRadius: "pane", shadow: "paper" } },
    end: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 3.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderTopLeftRadius: "pane",
        borderTopRightRadius: "pane",
      },
    },
    named: { base: { flex: 1 } },
    over: {
      base: { text: "label", textWeight: "semibold", color: "paper.ink" },
      when: { ink: { light: { color: "paper.inkLight" } } },
    },
    nameBox: {
      base: { width: "full" },
      when: {
        ink: {
          dark: { borderColor: "paper.ink" },
          light: { borderColor: "paper.inkLight" },
        },
        field: {
          name: {
            paddingBottom: 0.5,
            borderBottomWidth: "pen",
          },
        },
      },
    },
    name: {
      base: { text: "displaySmall", textWeight: "bold", color: "paper.ink" },
      when: { ink: { light: { color: "paper.inkLight" } } },
    },
    rest: {
      base: {
        width: "full",
        paddingTop: 1,
        paddingBottom: 1.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderBottomLeftRadius: "pane",
        borderBottomRightRadius: "pane",
      },
    },
    rule: {
      base: {
        width: "full",
        borderTopWidth: "hair",
        borderColor: "paper.ruleNight",
      },
    },
    row: {
      base: {
        width: "full",
        minHeight: "row",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 1.5,
      },
    },
    says: {
      base: { maxWidth: "full" },
      // Beside a switch or a pick, the words take the room, and wrap in it.
      when: { end: { control: { flex: 1 } } },
    },
    label: {
      base: {
        text: "bodyLarge",
        textWeight: "medium",
        color: "paper.inkLight",
      },
    },
    note: { base: { text: "label", color: "paper.inkRustLight" } },
    // What is set takes the room the label leaves, and stands at the far edge.
    side: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 2,
      },
      when: { end: { value: { flex: 1 } } },
    },
    value: {
      base: { text: "bodyLarge", textAlign: "right", color: "paper.inkLight" },
    },
    // Picks that name themselves, side by side.
    picks: {
      base: {
        width: "full",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 2,
        paddingTop: 3,
        paddingBottom: 1,
      },
    },
    // Something set into the card: an address to copy, a photo to add.
    held: { base: { width: "full", paddingVertical: 2.5, gap: 1 } },
    tile: {
      base: {
        width: "full",
        minHeight: "row",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingLeft: 3.5,
        paddingRight: 1,
        borderRadius: "control",
        backgroundColor: "paper.labelNight",
      },
    },
    tileWords: {
      base: {
        text: "bodyLarge",
        textWeight: "medium",
        color: "paper.inkLight",
      },
    },
    until: { base: { text: "label", color: "paper.inkLight" } },
    small: {
      base: {
        width: "full",
        flexDirection: "row",
        borderRadius: "pane",
        shadow: "paper",
      },
    },
    smallEnd: {
      base: {
        width: "ticketStub",
        alignItems: "center",
        justifyContent: "center",
        borderTopLeftRadius: "pane",
        borderBottomLeftRadius: "pane",
      },
    },
    smallRest: {
      base: {
        flex: 1,
        minHeight: "ticketDay",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 2.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderTopRightRadius: "pane",
        borderBottomRightRadius: "pane",
      },
    },
    smallWords: { base: { flex: 1 } },
    smallName: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
    },
    smallLine: { base: { text: "body", color: "paper.inkLight" } },
  },
});
export type PlateLook = typeof plateLook;
