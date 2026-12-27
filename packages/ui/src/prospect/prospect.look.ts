import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/**
 * Somebody the chapter is getting to know, as the ticket's sibling: who they
 * are on a bright end in their stage's color, and the rest of it in the same
 * color with the lights down. Opened, it is the same card, taller, with how
 * far they have come. A row has the end alone, as a round face.
 */
export const prospectLook = look({
  name: "prospect",
  variants: {
    color: TICKET_COLOURS,
    size: ["small"],
    corner: ["menu"],
    line: ["late"],
    step: ["ahead"],
  },
  parts: {
    face: {
      base: {
        width: 10,
        height: 10,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        size: { small: { width: 7, height: 7 } },
      },
    },
    faceWords: {
      base: { text: "body", textWeight: "bold", color: "paper.ink" },
      when: { size: { small: { text: "small", textWeight: "bold" } } },
    },
    dot: {
      base: { width: 2.5, height: 2.5, borderRadius: "full" },
      when: { color: inEachColour("backgroundColor", "ticketStub") },
    },
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        minHeight: "taskCard",
        borderRadius: "group",
        shadow: "paper",
      },
      when: {
        size: {
          small: { minHeight: "taskCardSmall", borderRadius: "control" },
        },
      },
    },
    stub: {
      base: {
        width: "taskStub",
        alignItems: "center",
        justifyContent: "center",
        borderTopLeftRadius: "group",
        borderBottomLeftRadius: "group",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        size: {
          small: {
            width: 10,
            borderTopLeftRadius: "control",
            borderBottomLeftRadius: "control",
          },
        },
      },
    },
    initials: {
      base: { text: "title", textWeight: "bold", color: "paper.ink" },
      when: { size: { small: { text: "label", textWeight: "bold" } } },
    },
    body: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingVertical: 2.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderTopRightRadius: "group",
        borderBottomRightRadius: "group",
      },
      when: {
        color: cutInEachColour,
        size: {
          small: {
            paddingVertical: 1.5,
            paddingLeft: 2.5,
            paddingRight: 2,
            borderTopRightRadius: "control",
            borderBottomRightRadius: "control",
          },
        },
      },
    },
    words: { base: { flex: 1 } },
    name: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: { size: { small: { text: "label", textWeight: "bold" } } },
    },
    line: {
      base: { text: "body", color: "paper.inkLight" },
      when: {
        size: { small: { text: "meta" } },
        line: {
          late: { color: "paper.inkRustLight", textWeight: "bold" },
        },
      },
    },
    end: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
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
        width: "ticketStub",
        alignItems: "center",
        paddingTop: 4,
        borderTopLeftRadius: "pane",
        borderBottomLeftRadius: "pane",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        size: { small: { width: "ticketStubSmall" } },
      },
    },
    sideWords: {
      base: { text: "display", textWeight: "bold", color: "paper.ink" },
      when: { size: { small: { text: "heading", textWeight: "bold" } } },
    },
    main: {
      base: {
        flex: 1,
        gap: 2.5,
        paddingTop: 4,
        paddingBottom: 4,
        paddingLeft: 4,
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
    title: {
      base: {
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    by: { base: { text: "body", color: "paper.inkLight" } },
    menu: { base: { position: "absolute", top: 2.5, right: 1 } },
    track: { base: { width: "full", gap: 1.5, marginTop: 1 } },
    steps: { base: { width: "full", flexDirection: "row", gap: 1 } },
    step: {
      base: { flex: 1, height: 1.5, borderRadius: "bar" },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        step: { ahead: { backgroundColor: "paper.ruleNight" } },
      },
    },
    stages: {
      base: {
        width: "full",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 2,
      },
    },
    stageNow: {
      base: {
        flexGrow: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
      },
    },
    stage: {
      base: {
        text: "body",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    next: { base: { text: "body", color: "paper.inkLight" } },
    stands: {
      base: { text: "bodyLarge", textWeight: "bold", color: "paper.inkLight" },
    },
  },
});
export type ProspectLook = typeof prospectLook;
