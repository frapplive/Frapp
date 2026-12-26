import { look } from "../look/look";

/**
 * A pill on a sheet of paper: a role somebody holds, a type an event can be,
 * who may read something. One that is picked is filled with its own color.
 */
export const paperChipLook = look({
  name: "paper-chip",
  variants: {
    size: ["small"],
    color: [
      "plain",
      "amber",
      "coral",
      "sky",
      "pink",
      "sand",
      "lime",
      "teal",
      "green",
    ],
    picked: [
      "plain",
      "amber",
      "coral",
      "sky",
      "pink",
      "sand",
      "lime",
      "teal",
      "green",
    ],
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
        borderRadius: "full",
        backgroundColor: "paper.label",
      },
      when: {
        size: { small: { minHeight: 7, paddingLeft: 2.5 } },
        picked: {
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
      },
    },
    // A role's color is the chapter's own, so the drawing paints it.
    dot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.underFar",
      },
      when: {
        color: {
          plain: { backgroundColor: "dot.plain" },
          amber: { backgroundColor: "dot.amber" },
          coral: { backgroundColor: "dot.coral" },
          sky: { backgroundColor: "dot.sky" },
          pink: { backgroundColor: "dot.pink" },
          sand: { backgroundColor: "dot.sand" },
          lime: { backgroundColor: "dot.lime" },
          teal: { backgroundColor: "dot.teal" },
          green: { backgroundColor: "dot.green" },
        },
      },
    },
    check: { base: { width: 3.5, height: 3.5 } },
    tick: { base: { stroke: "paper.ink" } },
    // It gives way to its own length, never what is before it.
    word: {
      base: { text: "label", textWeight: "semibold", color: "paper.ink" },
    },
  },
});
export type PaperChipLook = typeof paperChipLook;
