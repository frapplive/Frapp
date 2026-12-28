import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { unreadPillLook } from "./unread-pill.look";
import { UNREAD_PILL_PRESS } from "./unread-pill.model";
import { UnreadPill as PhonePill } from "./unread-pill.phone";
import { unreadPillStates } from "./unread-pill.states";
import { UnreadPill as WebPill } from "./unread-pill.web";

describe.each(Object.entries(unreadPillStates))("%s", (_, state) => {
  it("looks and reads alike on both, and goes there", () => {
    const go = vi.fn();
    const web = draw(WebPill, { ...state, onClick: go });
    const phone = draw(PhonePill, { ...state, onPress: go });
    const { onWeb, onPhone } = drawnAlike(unreadPillLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(words(phone));
    expect(web.findByType("button").props).toMatchObject(
      pressAttributes(UNREAD_PILL_PRESS),
    );
    expect(phone.findByType(Pressable).props).toMatchObject(
      pressTag(UNREAD_PILL_PRESS),
    );
    act(() => {
      web.findByType("button").props.onClick({});
      phone.findByType(Pressable).props.onPress({});
    });
    expect(go).toHaveBeenCalledTimes(2);
  });
});
