import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { foldLineLook } from "./fold-line.look";
import { FoldLine as PhoneLine } from "./fold-line.phone";
import { foldLineStates } from "./fold-line.states";
import { FoldLine as WebLine } from "./fold-line.web";

describe.each(Object.entries(foldLineStates))("%s", (_, state) => {
  it("looks alike on both, and says whether it is open", () => {
    const web = draw(WebLine, state);
    const phone = draw(PhoneLine, state);
    const { onWeb, onPhone } = drawnAlike(foldLineLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(web.findByType("button").props["aria-expanded"]).toBe(state.open);
    expect(phone.findByType(Pressable).props.accessibilityState).toEqual({
      expanded: state.open,
    });
  });
});

it("is pressed on both", () => {
  const onPress = vi.fn();
  const state = { ...foldLineStates["more to show"]!, onPress };
  draw(WebLine, state).findByType("button").props.onClick();
  draw(PhoneLine, state).findByType(Pressable).props.onPress();
  expect(onPress).toHaveBeenCalledTimes(2);
});
