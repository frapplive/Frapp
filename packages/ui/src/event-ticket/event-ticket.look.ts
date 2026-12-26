import { look } from "../look/look";

const COLOURS = [
  "plain",
  "amber",
  "coral",
  "sky",
  "pink",
  "sand",
  "lime",
  "teal",
  "green",
] as const;

/**
 * An event's ticket, opened: its name and picture on the end in its type's
 * color, a line to tear along, and everything else on the white of it. New
 * event is the same ticket, filled in.
 */
export const eventTicketLook = look({
  name: "event-ticket",
  variants: {
    color: COLOURS,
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
        color: {
          plain: { backgroundColor: "ticketStub.plain" },
          amber: { backgroundColor: "ticketStub.amber" },
          coral: { backgroundColor: "ticketStub.coral" },
          sky: { backgroundColor: "ticketStub.sky" },
          pink: { backgroundColor: "ticketStub.pink" },
          sand: { backgroundColor: "ticketStub.sand" },
          lime: { backgroundColor: "ticketStub.lime" },
          teal: { backgroundColor: "ticketStub.teal" },
          green: { backgroundColor: "ticketStub.green" },
        },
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
        color: {
          plain: { fill: "ticketStub.plain" },
          amber: { fill: "ticketStub.amber" },
          coral: { fill: "ticketStub.coral" },
          sky: { fill: "ticketStub.sky" },
          pink: { fill: "ticketStub.pink" },
          sand: { fill: "ticketStub.sand" },
          lime: { fill: "ticketStub.lime" },
          teal: { fill: "ticketStub.teal" },
          green: { fill: "ticketStub.green" },
        },
      },
    },
    tearSheet: { base: { fill: "paper.sheet" } },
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
    sheet: {
      base: {
        width: "full",
        gap: 2.5,
        paddingTop: 1.5,
        paddingBottom: 4.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderBottomLeftRadius: "pane",
        borderBottomRightRadius: "pane",
        paper: "sheet",
      },
    },
    at: { base: { width: "full" } },
    day: { base: { text: "title", textWeight: "bold", color: "paper.ink" } },
    time: {
      base: { text: "bodyLarge", textWeight: "medium", color: "paper.ink" },
    },
    place: { base: { text: "bodyLarge", color: "paper.inkMuted" } },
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
      base: { text: "body", textWeight: "bold", color: "paper.ink" },
    },
    track: {
      base: {
        width: "full",
        height: 2,
        borderRadius: "full",
        overflow: "hidden",
        backgroundColor: "paper.label",
      },
    },
    // How far along is the caller's own figure, so the drawing sets its width.
    fill: {
      base: {
        height: "full",
        borderRadius: "full",
        backgroundColor: "paper.inkGreen",
      },
    },
    mark: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    markDot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.ring",
      },
    },
    markWord: {
      base: { text: "body", textWeight: "bold", color: "paper.inkRust" },
    },
    about: { base: { text: "body", color: "paper.ink" } },
    foot: {
      base: {
        width: "full",
        gap: 2,
        paddingTop: 2.5,
        borderTopWidth: "hair",
        borderColor: "paper.rule",
      },
    },
    footWords: { base: { text: "label", color: "paper.inkMuted" } },
    // The foot still on its way: the two lines its words take, and the pill.
    hold: { base: { width: "full", height: 10, justifyContent: "center" } },
    holdPill: {
      base: {
        width: "answerColumn",
        maxWidth: "full",
        height: 7,
        borderRadius: "full",
        backgroundColor: "paper.label",
      },
    },
    holdBar: {
      base: {
        width: "answerColumn",
        maxWidth: "full",
        height: 2.5,
        borderRadius: "mark",
        backgroundColor: "paper.label",
      },
    },
  },
});
export type EventTicketLook = typeof eventTicketLook;
