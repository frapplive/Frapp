import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { seasonCardLook } from "./season-card.look";
import { seasonCardDrawn } from "./season-card.model";
import {
  SeasonCard as PhoneCard,
  SeasonCardComing as PhoneComing,
} from "./season-card.phone";
import { seasonCardStates } from "./season-card.states";
import {
  SeasonCard as WebCard,
  SeasonCardComing as WebComing,
} from "./season-card.web";

describe.each(Object.entries(seasonCardStates))("%s", (_, state) => {
  it("draws the same parts and says the same on both", () => {
    const web = draw(WebCard, state);
    const phone = draw(PhoneCard, state);
    expect(partsOnPhone(seasonCardLook, phone).sort()).toEqual(
      partsOnWeb(seasonCardLook, web).sort(),
    );
    expect(words(phone).sort()).toEqual(words(web).sort());
  });
});

it("holds its place while it loads, and says nothing of a season yet", () => {
  const landed = seasonCardStates["with no days for bids"]!;
  // Where today is, and when it opened, come with the season.
  const later = ["day", "gone", "today", "until"];
  const shape = (parts: string[]) =>
    parts.filter((part) => !later.includes(part)).sort();
  const web = draw(WebComing, {});
  const phone = draw(PhoneComing, {});
  expect(shape(partsOnWeb(seasonCardLook, web))).toEqual(
    shape(partsOnWeb(seasonCardLook, draw(WebCard, landed))),
  );
  expect(shape(partsOnPhone(seasonCardLook, phone))).toEqual(
    shape(partsOnWeb(seasonCardLook, web)),
  );
  expect([...words(web), ...words(phone)].join("").trim()).toBe("");
});

const at = (state: string) => seasonCardDrawn(seasonCardStates[state]!);

it("puts today, and the days bids go out, between its first and last day", () => {
  expect(at("while bids go out").line).toEqual({
    gone: 0.35,
    bids: { start: 14 / 60, width: expect.closeTo(39 / 60) },
  });
  expect(at("before it opens").line!.gone).toBe(0);
  expect(at("with no days for bids").line!.bids).toBeNull();
  expect(at("when it is over").line).toBeNull();
});

it("says when it opened beside the next day that matters", () => {
  const says = (state: string) => {
    const { opened, standing } = at(state);
    return [opened, standing];
  };
  expect(says("while bids go out")).toEqual([
    "Opened December 7",
    "Bids until January 29, 2027",
  ]);
  expect(says("before it opens")).toEqual([null, "Opens December 7"]);
  expect(says("with no days for bids")[1]).toBe("Ends February 5");
  expect(says("when it is over")).toEqual([null, "Ended February 5"]);
});
