import { inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * A kind of thing, before its name in a list of kinds: a small ticket in an
 * event type's color, a bar in a recruitment stage's. Where the list is of
 * days, the day stands on the color.
 */
export const kindMarkLook = look({
  name: "kind-mark",
  variants: { color: TICKET_COLOURS, of: ["name", "place"] },
  parts: {
    ticket: {
      base: {
        flexDirection: "row",
        width: 10,
        height: 8,
        borderRadius: "chip",
        overflow: "hidden",
      },
    },
    stub: {
      base: {
        width: 3.5,
        height: "full",
        borderRightWidth: "hair",
        borderColor: "paper.inkMuted",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    rest: {
      base: {
        flex: 1,
        height: "full",
        justifyContent: "center",
        gap: 1,
        paddingLeft: 1.5,
      },
      when: { color: inEachColour("backgroundColor", "ticket") },
    },
    line: {
      base: { height: 0.5, borderRadius: "bar" },
      when: {
        of: {
          name: { width: 3.5, backgroundColor: "paper.inkLight" },
          place: { width: 2, backgroundColor: "paper.inkLightMuted" },
        },
      },
    },
    day: {
      base: {
        width: "controlLarge",
        // Grows with the reader's text size, so its two lines stay on it.
        minHeight: "controlLarge",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "control",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    month: { base: { text: "small", textWeight: "bold", color: "paper.ink" } },
    date: { base: { text: "title", textWeight: "bold", color: "paper.ink" } },
    bar: {
      base: { width: 2, height: 8, borderRadius: "bar" },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
  },
});
export type KindMarkLook = typeof kindMarkLook;
