import type { tallyLook } from "./tally.look";
import type { TallyProps, TallyTileProps } from "./tally.model";

type Part = keyof typeof tallyLook.parts;

/**
 * Every state these numbers can be in, and the parts either drawing must show
 * in it, in order. Written out, not worked out from the model.
 */
export const tallyStates: Record<string, { props: TallyProps; draws: Part[] }> =
  {
    "points, with a place in the chapter": {
      props: {
        color: "amber",
        figure: "60",
        unit: "points",
        name: "#2 of 23",
        line: "This semester",
        spoken: "60 points this semester, 2nd of 23",
      },
      draws: ["frame", "stub", "figure", "unit", "rest", "name", "line"],
    },
    "points with no place yet": {
      props: {
        color: "amber",
        figure: "12,480",
        unit: "karma points",
        name: "This semester",
        spoken: "12,480 karma points this semester",
      },
      draws: ["frame", "stub", "figure", "unit", "rest", "name"],
    },
  };

export const tallyTileStates: Record<
  string,
  { props: TallyTileProps; draws: Part[] }
> = {
  "hours with nothing owed": {
    props: {
      color: "coral",
      figure: "2.5",
      says: "Service hours this semester",
      spoken: "2.5 service hours this semester",
    },
    draws: ["tile", "top", "count", "under", "says"],
  },
  "hours toward what is owed": {
    props: {
      color: "teal",
      figure: "1.8",
      says: "of 3 study hours this week",
      share: 0.6,
      spoken: "1.8 of 3 study hours this week",
    },
    draws: ["tile", "top", "count", "under", "says", "bar", "done"],
  },
  "none of it done": {
    props: {
      color: "teal",
      figure: "0",
      says: "of 6 study hours by January 31",
      share: 0,
      spoken: "0 of 6 study hours by January 31",
    },
    draws: ["tile", "top", "count", "under", "says", "bar", "done"],
  },
};
