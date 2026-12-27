import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * Somebody the chapter is voting on, one at a time: their name on the bright
 * end of their stage's color, and under it, in the same color with the lights
 * down, what the chapter knows of them and how the vote stands.
 */
export const ballotLook = look({
  name: "ballot",
  variants: {
    color: TICKET_COLOURS,
    size: ["large"],
    tone: ["short"],
    answer: ["yes", "no", "abstain"],
  },
  parts: {
    frame: { base: { width: "full", borderRadius: "pane", shadow: "paper" } },
    top: {
      base: {
        gap: 1,
        paddingTop: 4,
        paddingBottom: 3.5,
        paddingLeft: 5,
        paddingRight: 5,
        borderTopLeftRadius: "pane",
        borderTopRightRadius: "pane",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    name: {
      base: { text: "displayLarge", textWeight: "bold", color: "paper.ink" },
      when: {
        size: { large: { text: "displayStage", textWeight: "bold" } },
      },
    },
    body: {
      base: {
        gap: 4,
        paddingTop: 4,
        paddingBottom: 5,
        paddingLeft: 5,
        paddingRight: 5,
        borderBottomLeftRadius: "pane",
        borderBottomRightRadius: "pane",
      },
      when: { color: cutInEachColour },
    },
    by: { base: { text: "body", color: "paper.inkLight" } },
    facts: {
      base: {
        width: "full",
        gap: 2.5,
        paddingTop: 4,
        borderTopWidth: "hair",
        borderColor: "paper.ruleNight",
      },
    },
    fact: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
      },
    },
    mark: {
      base: { width: "faceMedium", alignItems: "center" },
    },
    words: {
      base: { flex: 1, text: "bodyLarge", color: "paper.inkLight" },
    },
    // How many have voted.
    turnout: { base: { width: "full", gap: 2 } },
    bar: {
      base: {
        width: "full",
        height: 2,
        borderRadius: "bar",
        backgroundColor: "paper.ruleNight",
      },
    },
    fill: {
      base: { height: 2, borderRadius: "bar" },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        tone: { short: { backgroundColor: "paper.inkRustLight" } },
      },
    },
    // How many must.
    least: {
      base: {
        position: "absolute",
        top: 0,
        width: 0.5,
        height: 2,
        backgroundColor: "text",
      },
    },
    counts: {
      base: { width: "full", flexDirection: "row", flexWrap: "wrap", gap: 2 },
    },
    voted: {
      base: {
        flexGrow: 1,
        text: "body",
        textWeight: "bold",
        color: "paper.inkLight",
      },
      when: { size: { large: { text: "heading", textWeight: "bold" } } },
    },
    needed: {
      base: { text: "body", color: "paper.inkLight" },
      when: { size: { large: { text: "heading" } } },
    },
    // What came of it.
    outcome: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
      },
    },
    disc: {
      base: {
        width: "touch",
        height: "touch",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        backgroundColor: "paper.ruleNight",
      },
    },
    word: {
      base: {
        flex: 1,
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
      when: { size: { large: { text: "displayLarge", textWeight: "bold" } } },
    },
    split: { base: { width: "full", gap: 2 } },
    shares: { base: { width: "full", flexDirection: "row", gap: 1 } },
    share: {
      base: { height: 2, borderRadius: "bar" },
      when: {
        answer: {
          yes: { backgroundColor: "ok" },
          no: { backgroundColor: "paper.inkLightMuted" },
          abstain: { backgroundColor: "paper.ruleNight" },
        },
      },
    },
    // Whose turn it is, over the card.
    steps: { base: { width: "full", flexDirection: "row", gap: 1 } },
    step: {
      base: {
        flex: 1,
        height: 1.5,
        borderRadius: "bar",
        backgroundColor: "fillControl",
      },
    },
    come: {
      base: { height: 1.5, borderRadius: "bar", backgroundColor: "text" },
    },
  },
});
export type BallotLook = typeof ballotLook;
