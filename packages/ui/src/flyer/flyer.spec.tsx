import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { flyerLook } from "./flyer.look";
import { Flyer as PhoneFlyer } from "./flyer.phone";
import { flyerStates } from "./flyer.states";
import { Flyer as WebFlyer } from "./flyer.web";

describe.each(Object.entries(flyerStates))("%s", (_, { props, draws }) => {
  it("draws its parts, and says the same words, on both", () => {
    const onWeb = draw(WebFlyer, props);
    const onPhone = draw(PhoneFlyer, props);
    expect(partsOnWeb(flyerLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(flyerLook, onPhone)).toEqual(draws);
    expect(words(onPhone)).toEqual(words(onWeb));
  });
});

it("fades its tabs while none can be taken", () => {
  const { props } = flyerStates["one that can't be taken right now"]!;
  const seen = (held: boolean) =>
    styleOnPhone(flyerLook, draw(PhoneFlyer, { ...props, held }), "tabs");
  expect(seen(true).opacity).toBeLessThan(1);
  expect(seen(false).opacity).toBeUndefined();
});
