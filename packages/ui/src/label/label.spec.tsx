import { AA_NORMAL, flattenPaints, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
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

it("reads on every paper it is printed on", () => {
  const sheets = [
    ...[paper.sheet, paper.sheetEnd],
    ...[paper.peach, paper.peachEnd],
  ];
  const cuts = Object.values(ticket).flatMap(({ near, far }) => [near, far]);
  for (const [night, papers] of [
    [false, sheets],
    [true, cuts],
  ] as const)
    for (const ink of ["good", "bad", "plain"] as const) {
      const worn = draw(Label, { word: "Required", ink, night });
      const color = styleOnPhone(labelLook, worn, "word").color as string;
      const tint = styleOnPhone(labelLook, worn, "frame").backgroundColor;
      for (const under of papers)
        expect(
          contrastRatio(
            parseHex(color)!,
            flattenPaints([under, tint as string]),
          ),
          `${ink} on ${under}`,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
});
