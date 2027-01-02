import { look } from "../look/look";

/** A row a person puts in order, in a group: its grip, its words, its end. */
export const sortableLook = look({
  name: "sortable",
  variants: {
    by: ["touch"],
    as: ["heading"],
    ink: ["quiet"],
    line: ["struck"],
    weight: ["strong"],
    /** With nothing before its words, or after them. */
    start: ["inset"],
    end: ["inset"],
    /** The three-line handle, at the row's end. */
    grip: ["handle"],
  },
  parts: {
    row: {
      base: { flexDirection: "row", alignItems: "center", minHeight: "row" },
    },
    grip: {
      base: {
        width: 6,
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        color: "textFaint",
      },
      when: { grip: { handle: { width: "touch" } } },
    },
    /** What a sub-item steps in by. */
    step: { base: { width: 6 } },
    main: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
        paddingVertical: 2,
        paddingLeft: 2,
        paddingRight: 2,
      },
      when: {
        start: { inset: { paddingLeft: "controlInset" } },
        end: { inset: { paddingRight: "controlInset" } },
      },
    },
    /** As tall as the first line of the title. */
    lead: {
      base: { minHeight: "line.body", justifyContent: "center" },
      when: { by: { touch: { minHeight: "line.bodyLarge" } } },
    },
    // Level with a taller lead (a face, a stage's bar); a line that wraps
    // starts beside it.
    words: {
      base: {
        flex: 1,
        alignSelf: "stretch",
        justifyContent: "center",
        gap: 0.5,
      },
    },
    title: {
      base: { text: "body", color: "text" },
      when: {
        by: { touch: { text: "bodyLarge" } },
        as: {
          heading: {
            text: "label",
            textWeight: "semibold",
            color: "textMuted",
          },
        },
        ink: { quiet: { color: "textMuted" } },
        line: { struck: { textDecorationLine: "line-through" } },
        weight: { strong: { textWeight: "semibold" } },
      },
    },
    /** Beside a heading held: how many rows go with it. */
    count: { base: { text: "label", color: "textFaint" } },
    meta: { base: { text: "meta", color: "textMuted" } },
    end: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        paddingRight: "controlInset",
      },
      when: { by: { touch: { paddingRight: 1 } } },
    },
  },
});
export type SortableLook = typeof sortableLook;
