import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { TICKET_COLOURS } from "../look/colours";
import { classCardLook } from "./class-card.look";
import { ClassCard as PhoneClassCard } from "./class-card.phone";
import { classCardStates } from "./class-card.states";
import { ClassCard as WebClassCard } from "./class-card.web";

describe.each(Object.entries(classCardStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(classCardLook, draw(WebClassCard, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(classCardLook, draw(PhoneClassCard, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneClassCard, props))).toEqual(
      words(draw(WebClassCard, props)),
    );
  });
});

describe("what a class card looks like", () => {
  const FULL = classCardStates["a class with files"]!.props;

  it.each(TICKET_COLOURS)("can be read in %s", (color) => {
    const drawn = draw(PhoneClassCard, { ...FULL, color });
    const { stub, near, far } = ticket[color];
    const on = { code: [stub], name: [near, far], line: [near, far] };
    for (const [part, sides] of Object.entries(on))
      for (const side of sides)
        expect(
          contrastRatio(
            parseHex(styleOnPhone(classCardLook, drawn, part).color as string)!,
            parseHex(side)!,
          ),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});
