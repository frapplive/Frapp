export type Suggestion = {
  title: string;
  /** Somebody in your own chapter has a name; anybody else is another chapter. */
  by: string;
  day: string;
  upvotes: number;
  comments: number;
  /** Who in your own chapter upvoted it. */
  faces: readonly string[];
};

/**
 * The first four on the suggestions board, which Home and Chapters show. They
 * are made up, and none of them is something Frapp already does or has promised.
 */
export const SUGGESTIONS: readonly Suggestion[] = [
  {
    title: "Keep score for intramurals",
    by: "Another chapter",
    day: "Monday",
    upvotes: 12,
    comments: 6,
    faces: ["TV", "GM", "OB"],
  },
  {
    title: "Print the month so we can hang it up",
    by: "Another chapter",
    day: "Friday",
    upvotes: 9,
    comments: 4,
    faces: [],
  },
  {
    title: "One playlist everybody can add to for the bus",
    by: "Grace Moreno",
    day: "Sunday",
    upvotes: 7,
    comments: 9,
    faces: ["GM", "LA"],
  },
  {
    title: "A packing list on an event",
    by: "Another chapter",
    day: "Tuesday",
    upvotes: 4,
    comments: 2,
    faces: [],
  },
];
