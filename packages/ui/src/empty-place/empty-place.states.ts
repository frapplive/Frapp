import type { emptyPlaceLook } from "./empty-place.look";
import type { EmptyPlaceProps } from "./empty-place.model";

type Part = keyof typeof emptyPlaceLook.parts;

/** Every way an empty place stands, the parts it shows, and what it says. */
export const emptyPlaceStates: Record<
  string,
  { props: EmptyPlaceProps; draws: Part[]; says: string[] }
> = {
  "a page, for someone who can add": {
    props: { place: "photos", onAdd: () => {} },
    draws: ["frame", "title", "buttons"],
    says: ["No photographic evidence yet.", "New album"],
  },
  "a page, for someone who can't": {
    props: { place: "photos" },
    draws: ["frame", "title"],
    says: ["No photographic evidence yet."],
  },
  "one section among others": {
    props: { place: "day", onAdd: () => {} },
    draws: ["frame", "line", "buttons"],
    says: ["Wide open.", "New event"],
  },
};
