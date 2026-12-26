import { createElement } from "react";
import { paper } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { nameCardLook } from "./name-card.look";
import { NameCard as PhoneCard } from "./name-card.phone";
import { nameCardStates } from "./name-card.states";
import { NameCard as WebCard } from "./name-card.web";

describe.each(Object.entries(nameCardStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(nameCardLook, draw(WebCard, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(nameCardLook, draw(PhoneCard, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneCard, props))).toEqual(words(draw(WebCard, props)));
  });
});

describe("what a name card looks like", () => {
  const FULL = nameCardStates["a member with everything"]!.props;

  it("is a white sheet, whoever's it is", () => {
    const frame = styleOnPhone(nameCardLook, draw(PhoneCard, FULL), "frame");
    expect(frame.backgroundColor).toBe(paper.sheet);
  });

  it("puts a caller's press around the status alone, its chevron with it", () => {
    for (const Card of [PhoneCard, WebCard]) {
      const drawn = draw(Card, {
        ...FULL,
        status: { ...FULL.status!, mark: "down" },
        around: { status: (it) => createElement("nav", {}, it) },
      });
      const presses = drawn.findAllByType("nav" as never);
      expect(presses).toHaveLength(1);
      expect(words(presses[0]!).sort()).toEqual(["Online", "down"]);
    }
  });
});
