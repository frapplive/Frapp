import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  said,
  words,
} from "../../testing/parts";
import { figuresLook } from "./figures.look";
import {
  FigureBars as PhoneBars,
  Figures as PhoneFigures,
} from "./figures.phone";
import { figuresStates } from "./figures.states";
import { FigureBars as WebBars, Figures as WebFigures } from "./figures.web";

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

it("loads in the strip and the cells the numbers will stand in", () => {
  const web = draw(WebBars, {});
  const phone = draw(PhoneBars, {});
  const bars = drawnAlike(figuresLook, web, phone);
  expect(bars.onWeb).toEqual(bars.onPhone);
  const { props } = figuresStates["all three"]!;
  const { onPhone } = drawnAlike(
    figuresLook,
    draw(WebFigures, props),
    draw(PhoneFigures, props),
  );
  expect(bars.onPhone).toEqual(
    onPhone.filter(([part]) => part === "frame" || part === "cell"),
  );
  expect(said(web) + said(phone)).toBe("");
});
