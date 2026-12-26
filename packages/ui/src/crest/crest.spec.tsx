import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { crestLook } from "./crest.look";
import { Crest as PhoneCrest } from "./crest.phone";
import { crestStates } from "./crest.states";
import { Crest as WebCrest } from "./crest.web";

describe.each(Object.entries(crestStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(crestLook, draw(WebCrest, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(crestLook, draw(PhoneCrest, props))).toEqual(draws);
  });
});

it.each([
  ["web", WebCrest],
  ["the phone", PhoneCrest],
])("lets a caller move its light, and never the crest, on %s", (_, Crest) => {
  const moved: unknown[] = [];
  draw(Crest, {
    light: (drawn) => {
      moved.push(drawn);
      return drawn;
    },
  });
  expect(moved).toHaveLength(1);
});
