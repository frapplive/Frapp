import { View } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, styleOnPhone } from "../../testing/parts";
import { bubbleLook } from "./bubble.look";
import { Bubble as PhoneBubble } from "./bubble.phone";
import { bubbleStates } from "./bubble.states";
import { Bubble as WebBubble } from "./bubble.web";

describe.each(Object.entries(bubbleStates))("%s", (_, state) => {
  it("looks alike on both", () => {
    const { onWeb, onPhone } = drawnAlike(
      bubbleLook,
      draw(WebBubble, { ...state, children: null }),
      draw(PhoneBubble, { ...state, children: null }),
    );
    expect(onWeb).toEqual(onPhone);
  });
});

it("tucks its corners at the speaker's side, toward the rest of its stack", () => {
  const corners = (state: string) => {
    const style = styleOnPhone(
      bubbleLook,
      draw(PhoneBubble, { ...bubbleStates[state]!, children: null }),
      "frame",
    );
    return Object.keys(style).filter((key) => /(Left|Right)Radius$/.test(key));
  };
  expect(corners("a lone one")).toEqual([]);
  expect(corners("the first of a stack")).toEqual(["borderBottomLeftRadius"]);
  expect(corners("your own, in the middle of a stack")).toEqual([
    "borderTopRightRadius",
    "borderBottomRightRadius",
  ]);
});

it("keeps its own native view as a message is sent (#7504)", () => {
  for (const sending of [true, false])
    expect(
      draw(PhoneBubble, { sending, children: null }).findByType(View).props,
    ).toHaveProperty("collapsable", false);
});
