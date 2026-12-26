import type { factLook } from "./fact.look";
import type { FactProps } from "./fact.model";

type Part = keyof typeof factLook.parts;

const ALL: Part[] = ["frame", "label", "beside", "value"];

/** Every state a fact can be in, and the parts both drawings must show. */
export const factStates: Record<string, { props: FactProps; draws: Part[] }> = {
  "a fact": { props: { label: "Graduating", value: "2028" }, draws: ALL },
  "one still to fill in": {
    props: { label: "T-shirt size", value: "Add", is: "missing" },
    draws: ALL,
  },
  "an email, on a card": {
    props: {
      label: "Email",
      value: "sam@example.com",
      is: "link",
      place: "card",
    },
    draws: ALL,
  },
  "one changed where it stands": {
    props: { label: "Class", value: "Fall 2024", control: "Pick" },
    draws: ["frame", "label", "beside"],
  },
};
