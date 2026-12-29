import { look } from "../look/look";

/**
 * A council's recruitment season: its name on the bright end, and on the same
 * color in the dark its numbers, and where today is between its days.
 */
export const seasonCardLook = look({
  name: "season-card",
  variants: {},
  parts: {
    frame: { base: { width: "full", borderRadius: "pane", shadow: "paper" } },
    cut: {
      base: { width: "full", borderRadius: "pane", overflow: "hidden" },
    },
    end: {
      base: {
        justifyContent: "center",
        paddingVertical: 3,
        paddingLeft: 4,
        paddingRight: 4,
        backgroundColor: "ticketStub.season",
      },
    },
    term: { base: { text: "heading", textWeight: "bold", color: "paper.ink" } },
    rest: {
      base: {
        flexGrow: 1,
        gap: 4,
        paddingTop: 3.5,
        paddingBottom: 3.5,
        paddingLeft: 4,
        paddingRight: 4,
        paper: "ticket.season",
      },
    },
    stats: { base: { flexDirection: "row", gap: 3 } },
    stat: { base: { flex: 1 } },
    number: {
      base: {
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    says: { base: { text: "meta", color: "paper.inkLight" } },
    timeline: { base: { width: "full", gap: 2 } },
    // As tall as the day it marks, which stands proud of the line.
    line: {
      base: { width: "full", height: 4, justifyContent: "center" },
    },
    rail: {
      base: {
        width: "full",
        height: 2,
        borderRadius: "full",
        overflow: "hidden",
        backgroundColor: "paper.labelNight",
      },
    },
    gone: {
      base: {
        height: "full",
        borderRadius: "full",
        backgroundColor: "ticketStub.season",
      },
    },
    /** The days bids can go out. */
    bids: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        borderWidth: "pen",
        borderRadius: "full",
        borderColor: "ticketStub.season",
      },
    },
    today: {
      base: {
        position: "absolute",
        top: 0,
        width: 4,
        height: 4,
        borderRadius: "full",
        backgroundColor: "paper.inkLight",
      },
    },
    // With no room for both, the second goes under the first.
    days: {
      base: {
        width: "full",
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 3,
      },
    },
    day: { base: { text: "meta", color: "paper.inkLight" } },
    until: {
      base: {
        flexGrow: 1,
        text: "meta",
        textAlign: "right",
        color: "paper.inkLight",
      },
    },
  },
});
export type SeasonCardLook = typeof seasonCardLook;
