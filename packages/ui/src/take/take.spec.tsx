import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { takeLook } from "./take.look";
import { Take as PhoneTake } from "./take.phone";
import { takeStates } from "./take.states";
import { Take as WebTake } from "./take.web";

describe.each(Object.entries(takeStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(takeLook, draw(WebTake, props))).toEqual(draws);
    expect(partsOnPhone(takeLook, draw(PhoneTake, props))).toEqual(draws);
  });

  it("is faint while it can't be pressed", () => {
    const { opacity } = styleOnPhone(takeLook, draw(PhoneTake, props), "frame");
    expect(opacity ?? 1).toBe(props.held ? 0.38 : 1);
  });
});
