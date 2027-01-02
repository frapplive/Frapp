import { look } from "../look/look";

/**
 * The bounty board (#9507): a tavern's wooden board with notices pinned to
 * it, each on parchment with its points pressed into a wax seal. The one
 * place Frapp dresses a thing as paper on a board, on purpose
 * (`rulebook.md` § Words and look).
 */
export const questBoardLook = look({
  name: "quest-board",
  variants: {
    tilt: ["left", "right", "slight"],
    // "10,000" is set smaller, so it stays inside the seal.
    digits: ["few", "many"],
  },
  parts: {
    board: {
      base: {
        width: "full",
        gap: 4,
        paddingVertical: 4,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderRadius: "group",
        paper: "wood",
        shadow: "paper",
      },
    },
    sign: {
      base: {
        text: "title",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    notices: {
      base: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
    },
    // A notice and what can be done with it, which stands on the wood under
    // it, where the controls read as they do everywhere else.
    notice: {
      // Shrinks to a narrow board, down to the narrowest a notice reads at.
      base: { flexGrow: 1, flexShrink: 1, minWidth: "questNotice", gap: 2.5 },
    },
    paper: {
      base: {
        width: "full",
        alignItems: "center",
        gap: 2,
        paddingTop: 3,
        paddingBottom: 4,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "hoverWord",
        backgroundColor: "paper.parchment",
        shadow: "paper",
      },
      when: {
        tilt: {
          left: { tilt: "left" },
          right: { tilt: "right" },
          slight: { tilt: "slight" },
        },
      },
    },
    nail: {
      base: {
        width: "questNail",
        height: "questNail",
        borderRadius: "bar",
        backgroundColor: "paper.nail",
      },
    },
    // What the notice says, read as one line.
    says: {
      base: { width: "full", alignItems: "center", gap: 2 },
    },
    wanted: {
      base: {
        text: "label",
        textWeight: "bold",
        textAlign: "center",
        color: "paper.inkRust",
      },
    },
    title: {
      base: {
        text: "title",
        textWeight: "bold",
        textAlign: "center",
        color: "paper.ink",
      },
    },
    facts: {
      base: { text: "body", textAlign: "center", color: "paper.inkMuted" },
    },
    seal: {
      base: {
        width: "questSeal",
        height: "questSeal",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "drop",
        backgroundColor: "paper.seal",
        shadow: "paper",
      },
    },
    points: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: { digits: { many: { text: "label", textWeight: "bold" } } },
    },
    state: {
      base: {
        text: "label",
        textWeight: "semibold",
        textAlign: "center",
        color: "paper.inkRust",
      },
    },
    actions: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: 2,
      },
    },
  },
});
export type QuestBoardLook = typeof questBoardLook;
