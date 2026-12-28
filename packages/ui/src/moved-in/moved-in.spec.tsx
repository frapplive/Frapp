import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { movedInLook } from "./moved-in.look";
import { MovedInTile as PhoneTile } from "./moved-in.phone";
import { movedInStates } from "./moved-in.states";
import { MovedInTile as WebTile } from "./moved-in.web";

describe.each(Object.entries(movedInStates))("%s", (_, state) => {
  it("looks and reads alike on both", () => {
    const web = draw(WebTile, state);
    const phone = draw(PhoneTile, state);
    const { onWeb, onPhone } = drawnAlike(movedInLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(words(phone));
  });
});
