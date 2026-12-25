import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { boxLook } from "./box.look";
import { TickBox as PhoneBox } from "./box.phone";
import { boxStates } from "./box.states";
import { TickBox as WebBox } from "./box.web";

describe.each(Object.entries(boxStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(boxLook, draw(WebBox, props))).toEqual(draws);
    expect(partsOnPhone(boxLook, draw(PhoneBox, props))).toEqual(draws);
  });
});
