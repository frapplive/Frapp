import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { TICKET_COLOURS } from "../look/colours";
import { ballotLook } from "./ballot.look";
import {
  Ballot as PhoneBallot,
  BallotSteps as PhoneSteps,
} from "./ballot.phone";
import { ballotStates, ballotStepsStates } from "./ballot.states";
import { Ballot as WebBallot, BallotSteps as WebSteps } from "./ballot.web";

describe.each(Object.entries(ballotStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(ballotLook, draw(WebBallot, props))).toEqual(draws);
    expect(partsOnPhone(ballotLook, draw(PhoneBallot, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneBallot, props))).toEqual(
      words(draw(WebBallot, props)),
    );
  });
});

describe.each(Object.entries(ballotStepsStates))(
  "%s",
  (_, { props, draws }) => {
    it("draws its parts on both", () => {
      expect(partsOnWeb(ballotLook, draw(WebSteps, props))).toEqual(draws);
      expect(partsOnPhone(ballotLook, draw(PhoneSteps, props))).toEqual(draws);
    });
  },
);

it("leaves an answer nobody gave out of the split", () => {
  const drawn = draw(PhoneBallot, {
    ...ballotStates["one voted in, for a whole room"]!.props,
    split: { yes: 20, no: 0, abstain: 0, line: "20 yes" },
  });
  expect(
    partsOnPhone(ballotLook, drawn).filter((part) => part === "share"),
  ).toHaveLength(1);
});

it.each(TICKET_COLOURS)("can be read in %s", (color) => {
  const { stub, near, far } = ticket[color];
  const asked = draw(PhoneBallot, {
    ...ballotStates["one to answer"]!.props,
    color,
  });
  const short = draw(PhoneBallot, {
    ...ballotStates["one too few answered"]!.props,
    color,
  });
  for (const [drawn, part, sides] of [
    [asked, "name", [stub]],
    [asked, "by", [near, far]],
    [asked, "words", [near, far]],
    [short, "word", [near, far]],
    [short, "voted", [near, far]],
    [short, "needed", [near, far]],
  ] as const)
    for (const side of sides)
      expect(
        contrastRatio(
          parseHex(styleOnPhone(ballotLook, drawn, part).color as string)!,
          parseHex(side)!,
        ),
        part,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
});
