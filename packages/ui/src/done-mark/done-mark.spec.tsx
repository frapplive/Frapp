import { describe, expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { doneMarkLook } from "./done-mark.look";
import { DoneMark as PhoneMark } from "./done-mark.phone";
import { doneMarkStates } from "./done-mark.states";
import { DoneMark as WebMark } from "./done-mark.web";

describe.each(Object.entries(doneMarkStates))("%s", (_, state) => {
  it("looks alike on both, with a tick only once it is done", () => {
    const web = draw(WebMark, state);
    const phone = draw(PhoneMark, state);
    const { onWeb, onPhone } = drawnAlike(doneMarkLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const ticks = state.done ? 1 : 0;
    expect(web.findAllByType("path")).toHaveLength(ticks);
    expect(phone.findAllByType("Path" as never)).toHaveLength(ticks);
  });
});
