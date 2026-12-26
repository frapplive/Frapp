import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { detailLook } from "./detail.look";
import { Details as PhoneDetails } from "./detail.phone";
import { detailStates } from "./detail.states";
import { Details as WebDetails } from "./detail.web";

describe.each(Object.entries(detailStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(detailLook, draw(WebDetails, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(detailLook, draw(PhoneDetails, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneDetails, props))).toEqual(
      words(draw(WebDetails, props)),
    );
  });
});
