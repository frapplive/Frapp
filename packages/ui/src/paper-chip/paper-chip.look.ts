import { inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/** The line round a type's dot, so a pale one still shows on paper. */
const EDGE = { borderWidth: "hair", borderColor: "paper.inkMuted" } as const;

/**
 * A pill on a sheet of paper or a ticket: a role somebody holds, a type an
 * event can be, who may read something. One that is picked is filled with its own color.
 */
export const paperChipLook = look({
  name: "paper-chip",
  variants: {
    size: ["small"],
    on: ["ticket"],
    color: TICKET_COLOURS,
    picked: TICKET_COLOURS,
  },
  parts: {
    frame: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        minHeight: 8,
        paddingLeft: 3,
        paddingRight: 3,
        // Only felt once a long word wraps.
        paddingTop: 1,
        paddingBottom: 1,
        borderRadius: "full",
        backgroundColor: "paper.label",
      },
      when: {
        size: { small: { minHeight: 7, paddingLeft: 2.5 } },
        on: { ticket: { backgroundColor: "paper.labelNight" } },
        picked: inEachColour("backgroundColor", "ticketStub"),
      },
    },
    // A type's is its ticket's color. A role's is the chapter's own, so the
    // drawing paints it.
    dot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.underFar",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub", EDGE),
      },
    },
    check: { base: { width: 3.5, height: 3.5 } },
    tick: { base: { stroke: "paper.ink" } },
    // It gives way to its own length, never what is before it.
    word: {
      base: { text: "label", textWeight: "semibold", color: "paper.ink" },
      when: { on: { ticket: { color: "paper.inkLight" } } },
    },
  },
});
export type PaperChipLook = typeof paperChipLook;
