import { expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { playMarkLook } from "./play-mark.look";
import { PlayMark as PhoneMark } from "./play-mark.phone";
import { playMarkStates } from "./play-mark.states";
import { PlayMark as WebMark } from "./play-mark.web";

it.each(Object.entries(playMarkStates))("looks alike %s", (_, props) => {
  const web = draw(WebMark, props);
  const phone = draw(PhoneMark, props);
  const { onWeb, onPhone } = drawnAlike(playMarkLook, web, phone);
  expect(onWeb).toEqual(onPhone);
  expect(web.findByType(WebSymbol).props).toMatchObject({
    name: "play",
    size: phone.findByType(PhoneSymbol).props.size,
  });
});
