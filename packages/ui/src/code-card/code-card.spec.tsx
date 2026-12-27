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
import { codeCardLook } from "./code-card.look";
import { CodeCard as PhoneCodeCard } from "./code-card.phone";
import { codeCardStates } from "./code-card.states";
import { CodeCard as WebCodeCard } from "./code-card.web";

describe.each(Object.entries(codeCardStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(codeCardLook, draw(WebCodeCard, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(codeCardLook, draw(PhoneCodeCard, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneCodeCard, props))).toEqual(
      words(draw(WebCodeCard, props)),
    );
  });
});

it.each(["title", "address"])("can be read: its %s", (part) => {
  const drawn = draw(PhoneCodeCard, codeCardStates["a form's code"]!.props);
  for (const side of [paper.violet, paper.violetEnd])
    expect(
      contrastRatio(
        parseHex(
          styleOnPhone(codeCardLook, drawn, part as "title").color as string,
        )!,
        parseHex(side)!,
      ),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
