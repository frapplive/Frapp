import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { factLook } from "./fact.look";
import { Fact as PhoneFact } from "./fact.phone";
import { factStates } from "./fact.states";
import { Fact as WebFact } from "./fact.web";

describe.each(Object.entries(factStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(factLook, draw(WebFact, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(factLook, draw(PhoneFact, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    const said = (Fact: typeof WebFact) =>
      words(draw(Fact, props)).join("").replace("\u200b", "");
    expect(said(PhoneFact)).toBe(said(WebFact));
  });
});

it("breaks an address before its @, but never in words that can be copied", () => {
  const email = factStates["an email, on a card"]!.props;
  const said = (selectable: boolean) =>
    words(draw(PhoneFact, { ...email, selectable }));
  expect(said(false)).toContain("sam\u200b@example.com");
  expect(said(true)).toContain("sam@example.com");
});
