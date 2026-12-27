import type { ballotLook } from "./ballot.look";
import type { BallotProps, BallotStepsProps } from "./ballot.model";

type Part = keyof typeof ballotLook.parts;

const HEAD = ["frame", "top", "name", "body"] as const;
const FACT = ["fact", "mark", "words"] as const;
const TURNOUT = [
  ...(["turnout", "bar", "fill", "least"] as const),
  ...(["counts", "voted", "needed"] as const),
] as const;

/**
 * Every state a ballot can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const ballotStates: Record<
  string,
  { props: BallotProps; draws: Part[] }
> = {
  "one to answer": {
    props: {
      name: "Leo Park",
      color: "amber",
      rating: { average: "3.8", from: "from 5 ratings" },
      by: "Devin's prospect · Class of 2028",
      facts: [
        { key: "met", symbol: "•", words: "Met in person December 18" },
        { key: "last", symbol: "•", words: "Last contact Wednesday" },
      ],
    },
    draws: [...HEAD, "by", "facts", ...FACT, ...FACT],
  },
  "one whose vote is on now": {
    props: {
      name: "Sam Rivera",
      color: "amber",
      turnout: {
        fill: 0.375,
        mark: 0.5,
        line: "9 of 24 have voted",
        needed: "12 needed",
      },
    },
    draws: [...HEAD, ...TURNOUT],
  },
  "one voted in, for a whole room": {
    props: {
      name: "Theo Jensen",
      color: "amber",
      outcome: { word: "Passed", went: "passed" },
      split: {
        yes: 19,
        no: 2,
        abstain: 1,
        line: "19 yes, 2 no, 1 abstained",
        toPass: "67% to pass",
      },
      large: true,
    },
    draws: [
      ...HEAD,
      ...(["outcome", "disc", "word", "split", "shares"] as const),
      ...(["share", "share", "share"] as const),
      ...(["counts", "voted", "needed"] as const),
    ],
  },
  "one voted down": {
    props: {
      name: "Gus Perry",
      color: "plain",
      outcome: { word: "Did not pass", went: "failed" },
    },
    draws: [...HEAD, "outcome", "disc", "word"],
  },
  "one too few answered": {
    props: {
      name: "Ben Walsh",
      color: "teal",
      outcome: { word: "Not enough votes", went: "short" },
      turnout: {
        fill: 0.25,
        mark: 0.5,
        line: "6 of 24 voted",
        needed: "12 needed",
        short: true,
      },
    },
    draws: [...HEAD, "outcome", "disc", "word", ...TURNOUT],
  },
};

export const ballotStepsStates: Record<
  string,
  { props: BallotStepsProps; draws: Part[] }
> = {
  "the first of three": {
    props: { at: 1, of: 3 },
    draws: ["steps", "step", "come", "step", "step"],
  },
  "the ninth of thirty, as one bar": {
    props: { at: 9, of: 30 },
    draws: ["steps", "step", "come"],
  },
};
