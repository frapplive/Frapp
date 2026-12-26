import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * A meeting as a ticket: the shape an event has in Calendar, with its date on
 * the stub where the hour goes, and what happened on the rest. Opened, it is
 * the same ticket, taller.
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
    picked: {
      base: {
        width: 7,
        height: 7,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        backgroundColor: "event.amber",
      },
    },
    // Opened.
    sheet: {
      base: {
        width: "full",
        flexDirection: "row",
        borderRadius: "pane",
        shadow: "paper",
      },
    },
    side: {
      base: {
        width: "ticketDayStub",
        alignItems: "center",
        paddingTop: 4,
        paddingLeft: 1,
        color: "paper.ink",
        borderTopLeftRadius: "pane",
        borderBottomLeftRadius: "pane",
      },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    main: {
      base: {
        flex: 1,
        gap: 2.5,
        paddingTop: 4,
        paddingBottom: 4,
        paddingLeft: 1.5,
        paddingRight: 4,
        borderTopRightRadius: "pane",
        borderBottomRightRadius: "pane",
      },
      when: { color: cutInEachColour },
    },
    head: {
      base: { width: "full" },
      when: { corner: { menu: { paddingRight: 8 } } },
    },
    name: {
      base: {
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    when: {
      base: {
        text: "bodyLarge",
        textWeight: "bold",
        color: "paper.inkLight",
        marginTop: 1,
      },
    },
    place: { base: { text: "body", color: "paper.inkLight" } },
    count: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 2,
        // As tall read as it is on its way, so nothing under it moves.
        minHeight: 7,
      },
    },
    countWords: {
      base: { text: "body", textWeight: "semibold", color: "paper.inkLight" },
    },
    holdBar: {
      base: {
        width: "answerColumn",
        maxWidth: "full",
        height: 2.5,
        borderRadius: "mark",
        backgroundColor: "paper.labelNight",
      },
    },
    about: { base: { text: "body", color: "paper.inkLight" } },
    menu: { base: { position: "absolute", top: 2.5, right: 1 } },
  },
});
export type DayTicketLook = typeof dayTicketLook;
