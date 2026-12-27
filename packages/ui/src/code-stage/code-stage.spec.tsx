import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { codeStageLook } from "./code-stage.look";
import { CodeStage as PhoneCodeStage } from "./code-stage.phone";
import { codeStageStates } from "./code-stage.states";
import { CodeStage as WebCodeStage } from "./code-stage.web";

describe.each(Object.entries(codeStageStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(codeStageLook, draw(WebCodeStage, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(codeStageLook, draw(PhoneCodeStage, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneCodeStage, props))).toEqual(
      words(draw(WebCodeStage, props)),
    );
  });
});

it.each(["name", "line", "link"])("can be read: its %s", (part) => {
  const drawn = draw(PhoneCodeStage, codeStageStates["a form's code"]!.props);
  for (const side of [paper.violet, paper.violetEnd])
    expect(
      contrastRatio(
        parseHex(
          styleOnPhone(codeStageLook, drawn, part as "name").color as string,
        )!,
        parseHex(side)!,
      ),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
