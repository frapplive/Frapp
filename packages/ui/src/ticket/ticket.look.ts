import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * An event as a ticket: its hour on a stub in its type's color, a line to tear
 * along, and the rest in the same color with the lights down. The one coming
 * up is white and bigger; one that is over is dark all through.
 */
export const ticketLook = look({
  name: "ticket",
  variants: {
    color: TICKET_COLOURS,
    worn: TICKET_COLOURS,
    cut: [...TICKET_COLOURS, "sheet"],
    size: ["next", "small"],
    fit: ["narrow"],
    state: ["over"],
    name: ["long"],
  },
  parts: {
    frame: {
      base: { flexDirection: "row", width: "full", minHeight: "ticket" },
      when: {
        size: {
          next: { minHeight: "ticketNext" },
          small: { minHeight: "ticketSmall" },
        },
      },
    },
    stub: {
      base: {
        width: "ticketStub",
        paddingLeft: 1,
        alignItems: "center",
        justifyContent: "center",
        borderTopLeftRadius: "group",
        borderBottomLeftRadius: "group",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        worn: inEachColour("backgroundColor", "ticket"),
        size: {
          next: { width: "ticketStubNext" },
          small: {
            width: "ticketStubSmall",
            borderTopLeftRadius: "control",
            borderBottomLeftRadius: "control",
          },
        },
      },
    },
    hour: {
      base: { text: "hour", color: "paper.ink" },
      when: {
        size: {
          next: { text: "hourLarge" },
          small: { text: "title", textWeight: "bold" },
        },
        state: { over: { color: "paper.inkLight" } },
      },
    },
    under: {
      base: { text: "meta", textWeight: "bold", color: "paper.ink" },
      when: {
        size: {
          next: { text: "title", textWeight: "bold" },
          small: { text: "small", textWeight: "bold" },
        },
        state: { over: { color: "paper.inkLight" } },
      },
    },
    body: {
      base: {
        flex: 1,
        justifyContent: "center",
        paddingVertical: 3,
        paddingLeft: 2,
        paddingRight: 2,
        overflow: "hidden",
        borderTopRightRadius: "group",
        borderBottomRightRadius: "group",
      },
      when: {
        cut: {
          ...cutInEachColour,
          // Flat, as the strip it tears along is drawn.
          sheet: { backgroundColor: "paper.sheet" },
        },
        // The title stands over the picture's top, and a long one, which takes
        // two lines there, has its ticket grow so it still does.
        size: {
          next: { justifyContent: "flex-start", paddingVertical: 6 },
          small: {
            paddingVertical: 2,
            paddingLeft: 1,
            borderTopRightRadius: "control",
            borderBottomRightRadius: "control",
          },
        },
        name: { long: { minHeight: "ticketNextTall" } },
      },
    },
    picture: {
      base: {
        position: "absolute",
        right: 1,
        bottom: 0,
        width: "ticketPicture",
        height: "ticketPicture",
      },
      when: {
        size: {
          next: { width: "ticketPictureNext", height: "ticketPictureNext" },
        },
        state: { over: { opacity: "over" } },
      },
    },
    art: { base: { width: "full", height: "full" } },
    title: {
      base: {
        text: "title",
        textWeight: "bold",
        color: "paper.inkLight",
        paddingRight: "ticketPicture",
      },
      when: {
        size: {
          next: {
            text: "heading",
            textWeight: "bold",
            color: "paper.ink",
            paddingRight: 2,
          },
          small: { text: "label", textWeight: "bold", paddingRight: 0 },
        },
        // With no room for the picture, the words have its place.
        fit: { narrow: { paddingRight: 0 } },
      },
    },
    place: {
      base: {
        text: "label",
        color: "paper.inkLight",
        marginTop: 0.5,
        paddingRight: "ticketPicture",
      },
      when: {
        size: {
          next: {
            text: "body",
            color: "paper.inkMuted",
            paddingRight: "ticketPictureNext",
          },
          small: { text: "meta", marginTop: 0, paddingRight: 0 },
        },
        fit: { narrow: { paddingRight: 0 } },
      },
    },
    until: {
      base: {
        text: "label",
        color: "paper.inkMuted",
        marginTop: 2,
        paddingRight: "ticketPictureNext",
      },
      when: { fit: { narrow: { paddingRight: 0 } } },
    },
    label: { base: { alignSelf: "flex-start", marginTop: 2 } },
  },
});
export type TicketLook = typeof ticketLook;
