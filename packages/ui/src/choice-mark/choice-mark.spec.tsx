import { color, opacity, radius, size } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { HoverWords } from "../hover-word/hover-word.web";
import { glyphLook } from "../glyph/glyph.look";
import { choiceMarkLook } from "./choice-mark.look";
import {
  ChoiceMark as PhoneMark,
  CircleButton as PhoneCircle,
} from "./choice-mark.phone";
import { choiceMarkStates } from "./choice-mark.states";
import {
  ChoiceMark as WebMark,
  CircleButton as WebCircle,
} from "./choice-mark.web";

// A hover word waits on it.
vi.stubGlobal("window", globalThis);

describe.each(Object.entries(choiceMarkStates))("%s", (_, state) => {
  it("is one frame, ticked once it is picked, on both", () => {
    const tick = state.ticked ? ["frame", "pen"] : [];
    const web = draw(WebMark, state.props);
    const phone = draw(PhoneMark, state.props);
    expect(partsOnWeb(choiceMarkLook, web)).toEqual(["frame"]);
    expect(partsOnPhone(choiceMarkLook, phone)).toEqual(["frame"]);
    const { onWeb, onPhone } = drawnAlike(choiceMarkLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(partsOnWeb(glyphLook, web)).toEqual(tick);
    expect(partsOnPhone(glyphLook, phone)).toEqual(tick);
  });
});

it("tells one from any by its shape, and a picked one by its fill", () => {
  const styleOf = (name: string) =>
    styleOnPhone(
      choiceMarkLook,
      draw(PhoneMark, choiceMarkStates[name]!.props),
      "frame",
    );
  expect(styleOf("one of several, not picked")).toMatchObject({
    borderRadius: radius.full,
    borderColor: color.controlMark,
    borderWidth: 2,
  });
  expect(styleOf("any of several, picked")).toMatchObject({
    borderRadius: radius.mark,
    backgroundColor: color.mainButton,
  });
  expect(styleOf("a task still open past its time")).toMatchObject({
    borderColor: color.bad,
  });
  expect(styleOf("a photo, not picked")).toMatchObject({
    borderColor: color.mainButton,
    backgroundColor: color.scrim,
  });
  expect(styleOf("a photo, picked").backgroundColor).toBe(color.mainButton);
  expect(styleOf("picked, and it can't be changed").opacity).toBe(
    opacity.disabled,
  );
});

describe("the mark as a press", () => {
  const props = {
    label: "Mark Sam Lee joined",
    track: "board: joined",
    overdue: true,
  };

  it("looks alike on both, and says whose it is", () => {
    const onPress = vi.fn();
    const web = draw(HoverWords, {
      children: <WebCircle {...props} word="Mark joined" onPress={onPress} />,
    });
    const phone = draw(PhoneCircle, { ...props, onPress });
    const { onWeb, onPhone } = drawnAlike(choiceMarkLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const button = web.findByType("button").props;
    const pressable = phone.findByType(Pressable).props;
    expect(button["aria-label"]).toBe(props.label);
    expect(pressable.accessibilityLabel).toBe(props.label);
    const { top, bottom, left, right } = pressable.hitSlop;
    expect(size.icon + top + bottom).toBeGreaterThanOrEqual(size.touch);
    expect(size.icon + left + right).toBeGreaterThanOrEqual(size.touch);
    pressable.onPress();
    button.onClick({ detail: 1 });
    // The second of a double click may land on what came in its place.
    button.onClick({ detail: 2 });
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});
