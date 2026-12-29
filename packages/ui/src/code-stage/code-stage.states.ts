import { SAMPLE_CODE } from "../scan-code/scan-code.states";
import type { codeStageLook } from "./code-stage.look";
import type { CodeStageProps } from "./code-stage.model";

type Part = keyof typeof codeStageLook.parts;

/** Every state a code on a whole screen can be in, and the parts drawn. */
export const codeStageStates: Record<
  string,
  { props: CodeStageProps; draws: Part[] }
> = {
  "a form's code": {
    props: {
      name: "Beta Theta Omega",
      line: "Scan to sign up for rush",
      code: { drawing: SAMPLE_CODE, label: "QR code for Quad table" },
      foot: "app.frapp.live/f/94vqd4wd9a",
    },
    draws: ["frame", "words", "name", "line", "code", "link"],
  },
  "one with no code to scan now": {
    props: {
      name: "Risk management training",
      line: "Check-in isn't open",
      code: null,
    },
    draws: ["frame", "words", "name", "line"],
  },
};
