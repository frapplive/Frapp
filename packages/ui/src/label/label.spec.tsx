import { paper } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { labelLook } from "./label.look";
import { Label, Labels as PhoneLabels } from "./label.phone";
import { labelStates } from "./label.states";
import { Labels as WebLabels } from "./label.web";

describe.each(Object.entries(labelStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(labelLook, draw(WebLabels, props))).toEqual(draws);
    expect(partsOnPhone(labelLook, draw(PhoneLabels, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    const said = props.labels.map(({ word }) => word);
    expect(words(draw(PhoneLabels, props))).toEqual(said);
    expect(words(draw(WebLabels, props))).toEqual(said);
  });
});

it("is printed by the paper it is on: dark ink on a sheet, light on a color", () => {
  const seen = (night: boolean, part: string) =>
    styleOnPhone(
      labelLook,
      draw(Label, { word: "Required", ink: "bad" as const, night }),
      part,
    );
  expect(seen(false, "word").color).toBe(paper.inkRust);
  expect(seen(false, "frame").backgroundColor).toBe(paper.label);
  expect(seen(true, "word").color).toBe(paper.inkRustLight);
  expect(seen(true, "frame").backgroundColor).toBe(paper.labelNight);
});
