import type { detailLook } from "./detail.look";
import type { DetailsProps } from "./detail.model";

type Part = keyof typeof detailLook.parts;

/** Every state a card's details can be in, and the parts both must show. */
export const detailStates: Record<
  string,
  { props: DetailsProps; draws: Part[] }
> = {
  "who, and what it is worth": {
    props: {
      details: [
        { icon: "o", words: "Sam Abernathy" },
        { icon: "*", words: "5 points" },
      ],
    },
    draws: ["row", "item", "said", "words", "item", "said", "words"],
  },
  "a description": {
    props: {
      details: [
        { icon: "=", words: "Three feet by eight, with grommets.", long: true },
      ],
    },
    draws: ["row", "item", "said", "words"],
  },
  "a change still to be made": {
    props: {
      details: [{ icon: "~", words: "Starts", was: "7:00 PM", now: "8:00 PM" }],
    },
    draws: ["row", "item", "said", "words", "was", "now"],
  },
};
