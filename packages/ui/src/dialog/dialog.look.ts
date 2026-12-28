import { look } from "../look/look";

/** What a question says, over its answers. */
export const dialogLook = look({
  name: "dialog",
  variants: {},
  parts: {
    // In a row with its way back, where a long one goes to a second line.
    title: {
      base: {
        flexShrink: 1,
        text: "heading",
        textWeight: "bold",
        color: "text",
      },
    },
    line: { base: { marginTop: 1, text: "body", color: "textMuted" } },
    // The one thing it asks for besides an answer.
    field: { base: { marginTop: 3 } },
  },
});
export type DialogLook = typeof dialogLook;
