import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * An event's ticket, opened: its name and picture on the end in its type's
 * color, a line to tear along, and everything else on the same color in the
 * dark, as the small ticket has it. New event is the same ticket, filled in.
 */
export const eventTicketLook = look({
  name: "event-ticket",
  variants: {
    color: TICKET_COLOURS,
    corner: ["picture", "menu", "both"],
    field: ["name"],
  },
  parts: {
    frame: { base: { width: "full", borderRadius: "pane", shadow: "paper" } },
    // The colored end and the strip it tears along: the picture stands on the
    // line, over both.
    top: { base: { width: "full" } },
    end: {
      base: {
        justifyContent: "flex-end",
        minHeight: "ticketEnd",
        paddingTop: 4,
        paddingBottom: 1.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderTopLeftRadius: "pane",
        borderTopRightRadius: "pane",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        // The name keeps clear of what is in the corner.
        corner: {
          picture: { paddingRight: "ticketEndPictureRoom" },
          menu: { paddingRight: 12 },
          both: { paddingRight: "ticketEndPictureMenuRoom" },
        },
      },
    },
    nameBox: {
      base: { width: "full" },
      when: {
        field: {
          name: {
            paddingBottom: 1,
            borderBottomWidth: "pen",
            borderColor: "paper.inkMuted",
          },
        },
      },
    },
    name: {
      base: { text: "displaySmall", textWeight: "bold", color: "paper.ink" },
    },
    tear: {
      base: { width: "full", height: "ticketTear", flexDirection: "row" },
    },
    bite: { base: { width: 2, height: "full" } },
    // The line is laid over its box: a browser gives a drawing a height of its
    // own, which would stretch the strip.
    seam: { base: { flex: 1 } },
    line: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
    },
    tearEnd: {
      base: { fill: "ticketStub.plain" },
      when: {
        color: inEachColour("fill", "ticketStub"),
      },
    },
    tearRest: {
      base: { fill: "ticket.plain" },
      when: {
        color: inEachColour("fill", "ticket"),
      },
    },
    holes: { base: { stroke: "paper.inkMuted", opacity: "disabled" } },
    // Its foot is on the line, halfway down the strip.
    picture: {
      base: {
        position: "absolute",
        right: 2.5,
        bottom: 2,
        width: "ticketEndPicture",
        height: "ticketEndPicture",
      },
      when: { corner: { both: { right: 8 } } },
    },
    art: { base: { width: "full", height: "full" } },
    menu: { base: { position: "absolute", top: 1, right: 1 } },
    rest: {
      base: {
        width: "full",
        gap: 2.5,
        paddingTop: 1.5,
        paddingBottom: 4.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderBottomLeftRadius: "pane",
        borderBottomRightRadius: "pane",
      },
      when: {
        color: cutInEachColour,
      },
    },
    at: { base: { width: "full" } },
    day: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
    },
    time: {
      base: {
        text: "bodyLarge",
        textWeight: "medium",
        color: "paper.inkLight",
      },
    },
    place: { base: { text: "bodyLarge", color: "paper.inkLight" } },
    count: { base: { width: "full", gap: 1.5 } },
    countLine: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 3,
        // As tall read as it is on its way, so nothing under it moves.
        minHeight: 6,
      },
    },
    countWords: {
      base: { text: "body", textWeight: "bold", color: "paper.inkLight" },
    },
    track: {
      base: {
        width: "full",
        height: 2,
        borderRadius: "full",
        overflow: "hidden",
        backgroundColor: "paper.labelNight",
      },
    },
    // How far along is the caller's own figure, so the drawing sets its width.
    fill: {
      base: {
        height: "full",
        borderRadius: "full",
        backgroundColor: "paper.inkGreenLight",
      },
    },
    mark: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    markDot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.inkLate",
      },
    },
    markWord: {
      base: { text: "body", textWeight: "bold", color: "paper.inkRustLight" },
    },
    about: { base: { text: "body", color: "paper.inkLight" } },
    foot: {
      base: {
        width: "full",
        gap: 2,
        paddingTop: 2.5,
        borderTopWidth: "hair",
        borderColor: "paper.ruleNight",
      },
    },
    footWords: { base: { text: "label", color: "paper.inkLight" } },
    // The foot still on its way: the two lines its words take, and the pill.
    hold: { base: { width: "full", height: 10, justifyContent: "center" } },
    holdPill: {
      base: {
        width: "answerColumn",
        maxWidth: "full",
        height: 7,
        borderRadius: "full",
        backgroundColor: "paper.labelNight",
      },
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
  },
});
export type EventTicketLook = typeof eventTicketLook;
