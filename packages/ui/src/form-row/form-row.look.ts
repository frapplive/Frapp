import { look } from "../look/look";

export const formRowLook = look({
  name: "form-row",
  variants: {
    // Under a finger: its name the size a row's is, its value a pick row's.
    by: ["touch"],
    // At the row's end, or the row's own whole width.
    holds: ["end", "whole"],
  },
  parts: {
    line: {
      base: {
        minHeight: "row",
        justifyContent: "center",
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
      when: {
        holds: {
          end: {
            flexDirection: "row",
            justifyContent: "flex-start",
            alignItems: "center",
            gap: 3,
            paddingTop: 1.5,
            paddingBottom: 1.5,
          },
          whole: { gap: 1, paddingTop: 3, paddingBottom: 3 },
        },
      },
    },
    title: {
      base: { text: "body", textWeight: "semibold", color: "text" },
      when: { by: { touch: { text: "bodyLarge", textWeight: "semibold" } } },
    },
    /** What is picked at its end, more than one thing side by side. */
    end: {
      base: {
        flex: 1,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 2,
      },
    },
    value: {
      base: { typed: "body", color: "text", textAlign: "right", flex: 1 },
      when: { by: { touch: { typed: "label" } } },
    },
    problem: {
      base: {
        text: "meta",
        color: "bad",
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        paddingBottom: 3,
      },
    },
  },
});
export type FormRowLook = typeof formRowLook;
