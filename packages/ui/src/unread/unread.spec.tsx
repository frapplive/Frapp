import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { unreadLook } from "./unread.look";
import {
  UnreadCount as PhoneCount,
  UnreadDot as PhoneDot,
} from "./unread.phone";
import { unreadStates } from "./unread.states";
import { UnreadCount as WebCount, UnreadDot as WebDot } from "./unread.web";

describe.each(Object.entries(unreadStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both, in one look", () => {
    const web = draw(WebCount, props);
    const phone = draw(PhoneCount, props);
    expect(partsOnWeb(unreadLook, web)).toEqual(draws);
    expect(partsOnPhone(unreadLook, phone)).toEqual(draws);
    const { onWeb, onPhone } = drawnAlike(unreadLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(words(phone));
  });
});

it("stops counting at 99", () => {
  expect(words(draw(WebCount, { count: 240 }))).toEqual(["99+"]);
});

it("draws the dot on both, in one look", () => {
  const web = draw(WebDot, {});
  const { onWeb, onPhone } = drawnAlike(unreadLook, web, draw(PhoneDot, {}));
  expect(onWeb).toEqual(onPhone);
  expect(partsOnWeb(unreadLook, web)).toEqual(["dot"]);
});
