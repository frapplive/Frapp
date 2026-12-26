import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { personLook } from "./person.look";
import { Person as PhonePerson } from "./person.phone";
import { personStates } from "./person.states";
import { Person as WebPerson } from "./person.web";

describe.each(Object.entries(personStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(personLook, draw(WebPerson, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(personLook, draw(PhonePerson, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhonePerson, props))).toEqual(
      words(draw(WebPerson, props)),
    );
  });
});
