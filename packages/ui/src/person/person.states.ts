import type { personLook } from "./person.look";
import type { PersonProps } from "./person.model";

type Part = keyof typeof personLook.parts;

/** Every state a person can be in, and the parts both drawings must show. */
export const personStates: Record<
  string,
  { props: PersonProps; draws: Part[] }
> = {
  "an officer": {
    props: { face: "DO", name: "Devin", line: "Vice president" },
    draws: ["frame", "words", "name", "line"],
  },
  "an officer who can't be written to": {
    props: {
      face: "AR",
      name: "Avery",
      line: "President",
      note: "Email not shared",
    },
    draws: ["frame", "words", "name", "line", "note"],
  },
  "someone with nothing more to say": {
    props: { face: "SA", name: "Sam" },
    draws: ["frame", "words", "name"],
  },
};
