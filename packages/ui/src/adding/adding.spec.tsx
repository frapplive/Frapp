import { size } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { addingLook } from "./adding.look";
import { AddMore as PhoneAddMore, Adding as PhoneAdding } from "./adding.phone";
import { addingStates } from "./adding.states";
import { AddMore as WebAddMore, Adding as WebAdding } from "./adding.web";

describe.each(Object.entries(addingStates))("%s", (_, { props, draws }) => {
  it("draws its parts and says its words on both", () => {
    const [web, phone] = [draw(WebAdding, props), draw(PhoneAdding, props)];
    expect(partsOnWeb(addingLook, web)).toEqual(draws);
    expect(partsOnPhone(addingLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual(words(web));
  });

  it("is tall enough for a finger", () => {
    const { minHeight } = styleOnPhone(
      addingLook,
      draw(PhoneAdding, props),
      "frame",
    );
    expect(minHeight).toBe(size.touch);
  });
});

describe("the press that adds it", () => {
  const props = { track: "a list: add", words: "Add a line", onPress: vi.fn() };
  const [web, phone] = [draw(WebAddMore, props), draw(PhoneAddMore, props)];

  it.each([undefined, "press"] as const)("looks alike on both (%s)", (live) => {
    const { onWeb, onPhone } = drawnAlike(addingLook, web, phone, live);
    expect(onWeb).toEqual(onPhone);
  });

  it("adds one, from either", () => {
    web.findByType("button").props.onClick();
    phone.findByType(Pressable).props.onPress();
    expect(props.onPress).toHaveBeenCalledTimes(2);
  });
});
