import { look } from "../look/look";

/**
 * A task's note, opened: what it is, when it is due, what it takes, and its
 * steps to tick. New task is the same note, filled in.
 */
export const taskNoteLook = look({
  name: "task-note",
  variants: {
    paper: ["sheet", "peach"],
    corner: ["menu"],
    field: ["name"],
    line: ["bad"],
    step: ["open", "done", "bullet", "add"],
    tick: ["held"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        gap: 3,
        paddingTop: 4,
        paddingBottom: 4.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "pane",
        shadow: "paper",
      },
      when: {
        paper: { sheet: { paper: "sheet" }, peach: { paper: "peach" } },
      },
    },
    head: { base: { flexDirection: "row", alignItems: "flex-start", gap: 3 } },
    words: {
      base: { flex: 1 },
      when: { corner: { menu: { paddingRight: 8 } } },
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
    due: {
      base: {
        text: "body",
        textWeight: "bold",
        color: "paper.ink",
        marginTop: 1,
      },
      when: { line: { bad: { color: "paper.inkRust" } } },
    },
    by: { base: { text: "label", color: "paper.inkMuted" } },
    menu: { base: { position: "absolute", top: 1, right: 1 } },
    about: { base: { text: "body", color: "paper.ink" } },
    line: {
      base: { text: "label", color: "paper.inkMuted" },
      when: { line: { bad: { color: "paper.inkRust" } } },
    },
    steps: {
      base: {
        width: "full",
        paddingTop: 2,
        borderTopWidth: "hair",
        borderColor: "paper.rule",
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
    // As wide as the box by the name, so a step starts where the name does.
    lead: {
      base: { width: 7, alignItems: "center", justifyContent: "center" },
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
        backgroundColor: "paper.inkMuted",
      },
    },
    // The plus before a step still to write, and the cross that takes one off.
    glyph: { base: { width: 5, height: 5 } },
    pen: { base: { stroke: "paper.inkMuted" } },
    stepBox: { base: { flex: 1 } },
    stepWords: {
      base: { text: "body", color: "paper.ink" },
      when: {
        step: {
          done: {
            color: "paper.inkMuted",
            textDecorationLine: "line-through",
          },
          add: { color: "paper.inkMuted" },
        },
      },
    },
  },
});
export type TaskNoteLook = typeof taskNoteLook;
