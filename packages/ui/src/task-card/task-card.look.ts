import { look } from "../look/look";

/**
 * A task, the ticket's sibling: a cream end that says whose it is, and what it
 * is on charcoal. Everything that waits on somebody has this one shape, it
 * stands in one column, and opened it is the same card, taller. New task is
 * the opened one, filled in.
 */
export const taskCardLook = look({
  name: "task-card",
  variants: {
    size: ["small"],
    corner: ["menu"],
    field: ["name"],
    line: ["late"],
    button: ["held"],
    step: ["open", "done", "bullet", "add"],
    state: ["done"],
    tick: ["held"],
  },
  parts: {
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
        color: "paper.ink",
        backgroundColor: "ticketStub.task",
        borderTopLeftRadius: "group",
        borderBottomLeftRadius: "group",
      },
      when: {
        size: {
          small: {
            width: "taskStubSmall",
            borderTopLeftRadius: "control",
            borderBottomLeftRadius: "control",
          },
        },
      },
    },
    body: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 3,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        paper: "ticket.task",
        borderTopRightRadius: "group",
        borderBottomRightRadius: "group",
      },
      when: {
        size: {
          small: {
            paddingVertical: 2,
            paddingLeft: 2.5,
            paddingRight: 2.5,
            borderTopRightRadius: "control",
            borderBottomRightRadius: "control",
          },
        },
        corner: { menu: { paddingRight: 12 } },
      },
    },
    words: {
      base: { flex: 1 },
    },
    title: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: {
        size: { small: { text: "label", textWeight: "bold" } },
        state: {
          done: { textDecorationLine: "line-through", opacity: "over" },
        },
      },
    },
    line: {
      base: { text: "label", color: "paper.inkLightMuted", marginTop: 0.5 },
      when: {
        size: { small: { text: "meta", marginTop: 0 } },
        line: { late: { color: "paper.inkLate", textWeight: "bold" } },
      },
    },
    end: { base: { alignItems: "center", justifyContent: "center" } },
    take: {
      base: {
        width: "taskTake",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "full",
        backgroundColor: "event.amber",
      },
      when: { button: { held: { opacity: "disabled" } } },
    },
    takeWord: {
      base: { text: "label", textWeight: "bold", color: "paper.ink" },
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
        width: "taskStub",
        alignItems: "center",
        paddingTop: 4,
        color: "paper.ink",
        backgroundColor: "ticketStub.task",
        borderTopLeftRadius: "pane",
        borderBottomLeftRadius: "pane",
      },
    },
    main: {
      base: {
        flex: 1,
        gap: 3,
        paddingTop: 4,
        paddingBottom: 4,
        paddingLeft: 4,
        paddingRight: 4,
        paper: "ticket.task",
        borderTopRightRadius: "pane",
        borderBottomRightRadius: "pane",
      },
    },
    head: {
      base: { width: "full" },
      when: { corner: { menu: { paddingRight: 8 } } },
    },
    nameBox: {
      base: { width: "full" },
      when: {
        field: {
          name: {
            paddingBottom: 1,
            borderBottomWidth: "pen",
            borderColor: "paper.inkLightMuted",
          },
        },
      },
    },
    name: {
      base: {
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    due: {
      base: {
        text: "body",
        textWeight: "bold",
        color: "paper.inkLight",
        marginTop: 1,
      },
      when: { line: { late: { color: "paper.inkLate" } } },
    },
    by: { base: { text: "label", color: "paper.inkLightMuted" } },
    menu: { base: { position: "absolute", top: 2.5, right: 1 } },
    about: { base: { text: "body", color: "paper.inkLight" } },
    asked: {
      base: { text: "label", color: "paper.inkLightMuted" },
      when: { line: { late: { color: "paper.inkLate" } } },
    },
    steps: {
      base: {
        width: "full",
        paddingTop: 2,
        borderTopWidth: "hair",
        borderColor: "paper.ruleNight",
      },
    },
    step: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: 10,
      },
      when: { step: { bullet: { minHeight: 7, gap: 2 } } },
    },
    mark: {
      base: { width: 5, alignItems: "center", justifyContent: "center" },
      when: {
        step: { bullet: { width: 2 } },
        tick: { held: { opacity: "disabled" } },
      },
    },
    bullet: {
      base: {
        width: 1,
        height: 1,
        borderRadius: "full",
        backgroundColor: "paper.inkLightMuted",
      },
    },
    // The plus before a step still to write, and the cross that takes one off.
    glyph: { base: { width: 5, height: 5 } },
    pen: { base: { stroke: "paper.inkLightMuted" } },
    stepBox: { base: { flex: 1 } },
    stepWords: {
      base: { text: "body", color: "paper.inkLight" },
      when: {
        step: {
          done: {
            color: "paper.inkLightMuted",
            textDecorationLine: "line-through",
          },
          add: { color: "paper.inkLightMuted" },
        },
      },
    },
  },
});
export type TaskCardLook = typeof taskCardLook;
