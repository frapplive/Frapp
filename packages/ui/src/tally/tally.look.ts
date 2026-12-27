import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * A number of yours at the top of its page, on a card in its color: your
 * points and your place, or your hours and what they count toward.
 */
export const tallyLook = look({
  name: "tally",
  variants: { color: TICKET_COLOURS },
  parts: {
    frame: {
      base: {
        width: "full",
        minHeight: "ticketDay",
        flexDirection: "row",
        borderRadius: "pane",
        shadow: "paper",
      },
    },
    stub: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 2.5,
        paddingLeft: 6,
        paddingRight: 6,
        borderTopLeftRadius: "pane",
        borderBottomLeftRadius: "pane",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    figure: {
      base: { text: "displayLarge", textWeight: "bold", color: "paper.ink" },
    },
    unit: {
      base: {
        text: "label",
        textWeight: "semibold",
        textAlign: "center",
        color: "paper.ink",
      },
    },
    rest: {
      base: {
        flex: 1,
        justifyContent: "center",
        paddingVertical: 2.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderTopRightRadius: "pane",
        borderBottomRightRadius: "pane",
      },
      when: { color: cutInEachColour },
    },
    name: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
    },
    line: { base: { text: "body", color: "paper.inkLight" } },
    // Half a page wide, with the number on top.
    tile: { base: { flex: 1, borderRadius: "pane", shadow: "paper" } },
    top: {
      base: {
        width: "full",
        paddingVertical: 1.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderTopLeftRadius: "pane",
        borderTopRightRadius: "pane",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    count: {
      base: { text: "display", textWeight: "bold", color: "paper.ink" },
    },
    under: {
      base: {
        width: "full",
        flexGrow: 1,
        gap: 2,
        paddingTop: 2.5,
        paddingBottom: 3,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderBottomLeftRadius: "pane",
        borderBottomRightRadius: "pane",
      },
      when: { color: cutInEachColour },
    },
    says: {
      base: { text: "body", textWeight: "semibold", color: "paper.inkLight" },
    },
    bar: {
      base: {
        width: "full",
        height: 1.5,
        borderRadius: "bar",
        backgroundColor: "paper.labelNight",
        overflow: "hidden",
      },
    },
    done: {
      base: { height: "full", borderRadius: "bar" },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
  },
});
export type TallyLook = typeof tallyLook;
