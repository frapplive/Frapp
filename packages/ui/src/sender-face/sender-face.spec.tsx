import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { faceLook } from "../face/face.look";
import { flairLook } from "../flair/flair.look";
import { SenderFace as PhoneFace } from "./sender-face.phone";
import { senderFaceStates } from "./sender-face.states";
import { SenderFace as WebFace } from "./sender-face.web";

describe.each(Object.entries(senderFaceStates))("%s", (_, state) => {
  it("wears the same on both, and opens whose it is", () => {
    const open = vi.fn();
    const web = draw(WebFace, { ...state, onOpen: open });
    const phone = draw(PhoneFace, { ...state, onOpen: open });
    for (const look of [faceLook, flairLook]) {
      expect(partsOnWeb(look, web)).toEqual(partsOnPhone(look, phone));
    }
    act(() => {
      web.findByType("button").props.onClick({ currentTarget: null });
      phone.findByType(Pressable).props.onPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("is only looked at where no one is behind it", () => {
    expect(draw(WebFace, state).findAllByType("button")).toEqual([]);
    expect(draw(PhoneFace, state).findAllByType(Pressable)).toEqual([]);
  });
});
