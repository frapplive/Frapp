import type { nowLook } from "./now.look";
import type { NowProps } from "./now.model";

type Part = keyof typeof nowLook.parts;

export const nowStates: Record<string, { props: NowProps; draws: Part[] }> = {
  "being recorded": {
    props: { word: "Recording" },
    draws: ["frame", "dot", "word"],
  },
};
