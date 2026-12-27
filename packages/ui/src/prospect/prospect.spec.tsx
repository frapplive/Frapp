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
import { ratingLook } from "../rating/rating.look";
import { prospectLook } from "./prospect.look";
import {
  OpenedProspect as PhoneOpened,
  ProspectCard as PhoneCard,
} from "./prospect.phone";
import { openedProspectStates, prospectCardStates } from "./prospect.states";
import {
  OpenedProspect as WebOpened,
  ProspectCard as WebCard,
} from "./prospect.web";

describe.each(Object.entries(prospectCardStates))(
  "%s",
  (_, { props, draws }) => {
    it("draws its parts on both", () => {
      expect(partsOnWeb(prospectLook, draw(WebCard, props))).toEqual(draws);
      expect(partsOnPhone(prospectLook, draw(PhoneCard, props))).toEqual(draws);
    });

    it("says the same words on both", () => {
      expect(words(draw(PhoneCard, props))).toEqual(
        words(draw(WebCard, props)),
      );
    });
  },
);

describe.each(Object.entries(openedProspectStates))(
  "%s",
  (_, { props, draws }) => {
    it("draws its parts on both", () => {
      expect(partsOnWeb(prospectLook, draw(WebOpened, props))).toEqual(draws);
      expect(partsOnPhone(prospectLook, draw(PhoneOpened, props))).toEqual(
        draws,
      );
    });

    it("says the same words on both", () => {
      expect(words(draw(PhoneOpened, props))).toEqual(
        words(draw(WebOpened, props)),
      );
    });
  },
);

describe("what somebody looks like", () => {
  const reads = (ink: unknown, side: string) =>
    contrastRatio(parseHex(ink as string)!, parseHex(side)!);

  it.each(TICKET_COLOURS)("can be read in %s", (color) => {
    const { stub, near, far } = ticket[color];
    const quiet = draw(PhoneCard, {
      ...prospectCardStates["one gone quiet"]!.props,
      color,
    });
    const card = draw(PhoneCard, {
      ...prospectCardStates["one to reach out to"]!.props,
      color,
    });
    const opened = draw(PhoneOpened, {
      ...openedProspectStates["one of yours"]!.props,
      color,
    });
    for (const [drawn, part, sides] of [
      [card, "initials", [stub]],
      [card, "name", [near, far]],
      [card, "line", [near, far]],
      [quiet, "line", [near, far]],
      [opened, "sideWords", [stub]],
      [opened, "title", [near, far]],
      [opened, "by", [near, far]],
      [opened, "stage", [near, far]],
      [opened, "next", [near, far]],
    ] as const)
      for (const side of sides)
        expect(
          reads(styleOnPhone(prospectLook, drawn, part).color, side),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
    for (const part of ["average", "from"])
      expect(
        reads(styleOnPhone(ratingLook, opened, part).color, near),
        part,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("says a rating on both", () => {
    const { props } = openedProspectStates["one of yours"]!;
    expect(words(draw(WebOpened, props))).toContain("4.0");
  });
});
