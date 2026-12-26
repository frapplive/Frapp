import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { figuresLook } from "./figures.look";
import { Figures as PhoneFigures } from "./figures.phone";
import { figuresStates } from "./figures.states";
import { Figures as WebFigures } from "./figures.web";

describe.each(Object.entries(figuresStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(figuresLook, draw(WebFigures, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(figuresLook, draw(PhoneFigures, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneFigures, props))).toEqual(
      words(draw(WebFigures, props)),
    );
  });
});
