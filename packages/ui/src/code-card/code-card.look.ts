import { look } from "../look/look";

/** A sign-up form's code, held up at a table. */
export const codeCardLook = look({
  name: "code-card",
  variants: {},
  parts: {
    frame: {
      base: {
        width: "full",
        alignItems: "center",
        gap: 3,
        paddingTop: 5,
        paddingBottom: 4,
        paddingLeft: 4,
        paddingRight: 4,
        paper: "violet",
        borderRadius: "pane",
      },
    },
    title: {
      base: {
        text: "heading",
        textWeight: "bold",
        textAlign: "center",
        color: "paper.inkLight",
      },
    },
    link: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
      },
    },
    address: {
      base: { text: "body", flexShrink: 1, color: "paper.inkLightMuted" },
    },
    actions: { base: { width: "full", flexDirection: "row", gap: 2.5 } },
  },
});
export type CodeCardLook = typeof codeCardLook;
