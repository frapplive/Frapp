import { look } from "../look/look";

/** A sign-up form's code with the whole screen to itself. */
export const codeStageLook = look({
  name: "code-stage",
  variants: { size: ["small"] },
  parts: {
    frame: {
      base: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        paper: "violet",
      },
      when: { size: { small: { gap: 4 } } },
    },
    words: { base: { maxWidth: "full", gap: 0.5 } },
    name: {
      base: {
        text: "heading",
        textAlign: "center",
        color: "paper.inkLightMuted",
      },
      when: { size: { small: { text: "title" } } },
    },
    line: {
      base: {
        text: "pageName",
        textAlign: "center",
        color: "paper.inkLight",
      },
      when: { size: { small: { text: "displaySmall", textWeight: "bold" } } },
    },
    code: { base: { maxWidth: "full" } },
    link: {
      base: {
        maxWidth: "full",
        text: "heading",
        textAlign: "center",
        color: "paper.inkLight",
      },
      when: { size: { small: { text: "title" } } },
    },
  },
});
export type CodeStageLook = typeof codeStageLook;
