import { paper, ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { tearLook } from "./tear.look";
import { Tear as PhoneTear } from "./tear.phone";
import { tearStates } from "./tear.states";
import { Tear as WebTear } from "./tear.web";

describe.each(Object.entries(tearStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(tearLook, draw(WebTear, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(tearLook, draw(PhoneTear, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneTear, props))).toEqual(words(draw(WebTear, props)));
  });
});

describe("what a tear looks like", () => {
  /** A shape's paint, which no type of a view's style names. */
  const seen = (state: string, part: "stub" | "body") => {
    const { props } = tearStates[state]!;
    const style: object = styleOnPhone(tearLook, draw(PhoneTear, props), part);
    return "fill" in style && style.fill;
  };

  it("is the color of what is on each side of it", () => {
    expect(seen("a ticket's", "stub")).toBe(ticket.amber.stub);
    expect(seen("a ticket's", "body")).toBe(ticket.amber.near);
    expect(seen("one that is over", "stub")).toBe(ticket.sky.near);
    expect(seen("a white one's", "body")).toBe(paper.sheet);
  });
});
