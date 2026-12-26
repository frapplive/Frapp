import type { turnLook } from "./turn.look";
import type { QuestionProps, ReadStepProps, SourceProps } from "./turn.model";

type Part = keyof typeof turnLook.parts;
type States<P> = Record<string, { props: P; draws: Part[] }>;

export const questionStates: States<QuestionProps> = {
  "a question": {
    props: { children: "What’s still open before tonight’s meeting?" },
    draws: ["asked", "bubble", "question"],
  },
  "a long one, folded": {
    props: { children: "One line\n".repeat(9), folded: true },
    draws: ["asked", "bubble", "question"],
  },
};

export const readStepStates: States<ReadStepProps> = {
  "one of several": {
    props: { icon: "o", words: "Read 3 tasks" },
    draws: ["step", "rail", "line", "stepWords"],
  },
  "the last, which couldn't be read": {
    props: {
      icon: "o",
      words: "Couldn't read the minutes",
      failed: true,
      last: true,
    },
    draws: ["step", "rail", "stepWords"],
  },
};

export const sourceStates: States<SourceProps> = {
  "minutes, and the part of them": {
    props: {
      icon: "o",
      name: "Chapter meeting minutes",
      kind: "New business",
      day: "December 19",
    },
    draws: [
      ...(["source", "sourceWords", "sourceName"] as const),
      ...(["sourceKind", "sourceDay"] as const),
    ],
  },
  "one with only a name": {
    props: { icon: "o", name: "Bylaws" },
    draws: ["source", "sourceWords", "sourceName"],
  },
};
