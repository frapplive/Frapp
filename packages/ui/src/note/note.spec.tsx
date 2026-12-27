import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { noteLook } from "./note.look";
import { Note as PhoneNote } from "./note.phone";
import { noteStates } from "./note.states";
import { Note as WebNote } from "./note.web";

describe.each(Object.entries(noteStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(noteLook, draw(WebNote, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(noteLook, draw(PhoneNote, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneNote, props))).toEqual(words(draw(WebNote, props)));
  });
});
