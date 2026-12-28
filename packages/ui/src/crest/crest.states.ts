import type { crestLook } from "./crest.look";
import type { CrestProps } from "./crest.model";

type Part = keyof typeof crestLook.parts;

/** Every state the crest can be in, and the parts both drawings must show. */
export const crestStates: Record<string, { props: CrestProps; draws: Part[] }> =
  {
    "beside what it is doing": {
      props: { light: true },
      draws: ["frame", "light", "fade", "mark", "shape"],
    },
    "while it thinks": {
      props: { light: "breathing" },
      draws: ["frame", "light", "fade", "mark", "shape"],
    },
    "in a row, at rest": { props: {}, draws: ["frame", "mark", "shape"] },
    "under an answer": {
      props: { size: "end" },
      draws: ["frame", "mark", "shape"],
    },
    "over the greeting": {
      props: { size: "large", light: true },
      draws: ["frame", "light", "fade", "mark", "shape"],
    },
  };
