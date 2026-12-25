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
 * An event as a ticket: its hour on a stub in its type's color, a line to tear
 * along, and the rest in the same color with the lights down. The one coming
 * up is white and bigger; one that is over is dark all through.
 */
export const ticketLook = look({
  name: "ticket",
  variants: {
    color: COLOURS,
    worn: COLOURS,
    cut: [...COLOURS, "sheet"],
    size: ["next", "small"],
    fit: ["narrow"],
    state: ["over"],
    name: ["long"],
    ink: ["good", "bad", "plain", "goodSheet", "badSheet", "plainSheet"],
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
        worn: {
          plain: { backgroundColor: "ticket.plain" },
          amber: { backgroundColor: "ticket.amber" },
          coral: { backgroundColor: "ticket.coral" },
          sky: { backgroundColor: "ticket.sky" },
          pink: { backgroundColor: "ticket.pink" },
          sand: { backgroundColor: "ticket.sand" },
          lime: { backgroundColor: "ticket.lime" },
          teal: { backgroundColor: "ticket.teal" },
          green: { backgroundColor: "ticket.green" },
        },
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
    tear: {
      base: { width: "ticketTear" },
      when: {
        size: {
          next: { width: "ticketTearNext" },
          small: { width: "ticketTearSmall" },
        },
      },
    },
    bite: {
      base: { width: "full", height: 2 },
      when: { size: { next: { height: 2.5 }, small: { height: 1.5 } } },
    },
    // The line is laid over its box: a browser gives a drawing a height of its
    // own, which would stretch the ticket.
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
    tearStub: {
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
        worn: {
          plain: { fill: "ticket.plain" },
          amber: { fill: "ticket.amber" },
          coral: { fill: "ticket.coral" },
          sky: { fill: "ticket.sky" },
          pink: { fill: "ticket.pink" },
          sand: { fill: "ticket.sand" },
          lime: { fill: "ticket.lime" },
          teal: { fill: "ticket.teal" },
          green: { fill: "ticket.green" },
        },
      },
    },
    tearBody: {
      base: { fill: "ticket.plain" },
      when: {
        cut: {
          plain: { fill: "ticket.plain" },
          amber: { fill: "ticket.amber" },
          coral: { fill: "ticket.coral" },
          sky: { fill: "ticket.sky" },
          pink: { fill: "ticket.pink" },
          sand: { fill: "ticket.sand" },
          lime: { fill: "ticket.lime" },
          teal: { fill: "ticket.teal" },
          green: { fill: "ticket.green" },
          sheet: { fill: "paper.sheet" },
        },
      },
    },
    holes: { base: { stroke: "paper.inkMuted", opacity: "disabled" } },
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
          plain: { paper: "ticket.plain" },
          amber: { paper: "ticket.amber" },
          coral: { paper: "ticket.coral" },
          sky: { paper: "ticket.sky" },
          pink: { paper: "ticket.pink" },
          sand: { paper: "ticket.sand" },
          lime: { paper: "ticket.lime" },
          teal: { paper: "ticket.teal" },
          green: { paper: "ticket.green" },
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
    label: {
      base: {
        alignSelf: "flex-start",
        marginTop: 2,
        paddingLeft: 1.5,
        paddingRight: 1.5,
        borderRadius: "mark",
        backgroundColor: "paper.labelNight",
      },
      when: {
        ink: {
          goodSheet: { backgroundColor: "paper.label" },
          badSheet: { backgroundColor: "paper.label" },
          plainSheet: { backgroundColor: "paper.label" },
        },
      },
    },
    labelWord: {
      base: { text: "meta", textWeight: "bold", color: "paper.inkLight" },
      when: {
        ink: {
          good: { color: "paper.inkGreenLight" },
          bad: { color: "paper.inkRustLight" },
          plain: { color: "paper.inkLight" },
          goodSheet: { color: "paper.inkGreen" },
          badSheet: { color: "paper.inkRust" },
          plainSheet: { color: "paper.inkMuted" },
        },
      },
    },
  },
});
export type TicketLook = typeof ticketLook;
