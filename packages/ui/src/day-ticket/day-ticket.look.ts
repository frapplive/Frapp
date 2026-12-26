import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * A meeting as a ticket: the shape an event has in Calendar, with its date on
 * the stub where the hour goes, and what happened on the rest.
 */
export const dayTicketLook = look({
  name: "day-ticket",
  variants: { color: TICKET_COLOURS, tall: ["points"], corner: ["menu"] },
  parts: {
    frame: {
      base: { flexDirection: "row", width: "full", minHeight: "ticketDay" },
    },
    stub: {
      base: {
        width: "ticketDayStub",
        paddingLeft: 1,
        alignItems: "center",
        justifyContent: "center",
        borderTopLeftRadius: "group",
        borderBottomLeftRadius: "group",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        tall: { points: { justifyContent: "flex-start", paddingTop: 3.5 } },
      },
    },
    month: {
      base: { text: "label", textWeight: "bold", color: "paper.ink" },
    },
    date: { base: { text: "date", color: "paper.ink" } },
    body: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        paddingVertical: 3,
        paddingLeft: 1.5,
        paddingRight: 3,
        borderTopRightRadius: "group",
        borderBottomRightRadius: "group",
      },
      when: { color: cutInEachColour },
    },
    words: { base: { flex: 1 } },
    title: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: { corner: { menu: { paddingRight: 8 } } },
    },
    line: { base: { text: "body", color: "paper.inkLight" } },
    points: { base: { gap: 1, marginTop: 2 } },
    point: { base: { flexDirection: "row", gap: 2.5 } },
    // About a line of the words tall, so the mark is level with the first.
    mark: { base: { height: 6, justifyContent: "center" } },
    dot: {
      base: {
        width: 1,
        height: 1,
        borderRadius: "full",
        backgroundColor: "paper.inkLight",
        opacity: "over",
      },
    },
    said: { base: { text: "body", color: "paper.inkLight", flexShrink: 1 } },
  },
});
export type DayTicketLook = typeof dayTicketLook;
