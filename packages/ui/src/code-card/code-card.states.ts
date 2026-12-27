import { SAMPLE_CODE } from "../scan-code/scan-code.states";
import type { codeCardLook } from "./code-card.look";
import type { CodeCardProps } from "./code-card.model";

type Part = keyof typeof codeCardLook.parts;

/** Every state a code's card can be in, and the parts both drawings must show. */
export const codeCardStates: Record<
  string,
  { props: CodeCardProps; draws: Part[] }
> = {
  "a form's code": {
    props: {
      title: "Scan to sign up for rush",
      code: {
        drawing: SAMPLE_CODE,
        label: "QR code for Quad table",
        size: "phone",
      },
      link: "app.frapp.live/f/94vqd4wd9a",
    },
    draws: ["frame", "title", "link", "address"],
  },
};
