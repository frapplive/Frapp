import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { pictureMarkLook } from "./picture-mark.look";
import { PictureMark as PhoneMark } from "./picture-mark.phone";
import { pictureMarkStates } from "./picture-mark.states";
import { PictureMark as WebMark } from "./picture-mark.web";

describe.each(Object.entries(pictureMarkStates))("%s", (_, props) => {
  it("looks and reads alike on both, and is left out by a screen reader", () => {
    const web = draw(WebMark, props);
    const phone = draw(PhoneMark, props);
    const { onWeb, onPhone } = drawnAlike(pictureMarkLook, web, phone);
    expect(onWeb.map(([part]) => part)).toEqual(["frame", "words"]);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual([props.words]);
    expect(words(phone)).toEqual([props.words]);
    expect(web.findAllByProps({ "aria-hidden": "true" })).toHaveLength(1);
    expect(
      phone.findAllByProps({ accessibilityElementsHidden: true }).length,
    ).toBeGreaterThan(0);
  });
});
