import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { ratingLook } from "./rating.look";
import { Rating as PhoneRating } from "./rating.phone";
import { ratingStates } from "./rating.states";
import { Rating as WebRating } from "./rating.web";

describe.each(Object.entries(ratingStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(ratingLook, draw(WebRating, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(ratingLook, draw(PhoneRating, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneRating, props))).toEqual(
      words(draw(WebRating, props)),
    );
  });
});
