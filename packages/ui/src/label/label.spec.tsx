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

it("is printed by the card it is on, a ticket's color or a task's charcoal", () => {
  const seen = (part: string, on?: "card") =>
    styleOnPhone(
      labelLook,
      draw(Label, { word: "Required", ink: "bad" as const, on }),
      part,
    );
  expect(seen("word").color).toBe(paper.inkRustLight);
  expect(seen("frame").backgroundColor).toBe(paper.labelNight);
  expect(seen("word", "card").color).toBe(paper.inkLate);
  expect(seen("frame", "card").backgroundColor).toBe(paper.labelTask);
});

it("reads on every paper it is printed on", () => {
  const { task, ...events } = ticket;
  const cuts = Object.values(events).flatMap(({ near, far }) => [near, far]);
  for (const [on, papers] of [
    [undefined, cuts],
    ["card", [task.near, task.far]],
  ] as const)
    for (const ink of ["good", "bad", "plain"] as const) {
      const worn = draw(Label, { word: "Required", ink, on });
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
