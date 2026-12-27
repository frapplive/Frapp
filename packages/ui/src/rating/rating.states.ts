import type { ratingLook } from "./rating.look";
import type { RatingProps } from "./rating.model";

type Part = keyof typeof ratingLook.parts;

/**
 * Every state a rating can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const ratingStates: Record<
  string,
  { props: RatingProps; draws: Part[] }
> = {
  "one on a card": {
    props: { average: "4.0", from: "from 5 ratings", on: "card" },
    draws: ["frame", "star", "shape", "average", "from"],
  },
  "one on the color itself": {
    props: { average: "3.8", from: "from 5 ratings", on: "stub" },
    draws: ["frame", "star", "shape", "average", "from"],
  },
  "one at the end of a row": {
    props: { average: "4.2", on: "row", label: "Rated 4.2 of 5" },
    draws: ["frame", "star", "shape", "average"],
  },
  "someone nobody has rated": {
    props: { average: null, from: "No ratings yet", on: "card" },
    draws: ["frame", "from"],
  },
};
