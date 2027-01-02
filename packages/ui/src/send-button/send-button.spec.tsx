import { composerAnatomy, size } from "@repo/theme/tokens";
import { color, radius } from "@repo/theme/phone";
import { Pressable, StyleSheet } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { HoverWords } from "../hover-word/hover-word.web";
import { sendButtonLook } from "./send-button.look";
import type { SendButtonProps } from "./send-button.model";
import { SendButton as PhoneSend } from "./send-button.phone";
import { sendButtonStates } from "./send-button.states";
import { SendButton as WebSend } from "./send-button.web";

// A hover word waits on it.
vi.stubGlobal("window", globalThis);

const onWeb = (props: SendButtonProps, onClick = () => {}) =>
  draw(HoverWords, { children: <WebSend {...props} onClick={onClick} /> });
const onPhone = (
  props: SendButtonProps & { inert?: boolean },
  press = vi.fn(),
) => draw(PhoneSend, { ...props, onPress: press });

describe.each(Object.entries(sendButtonStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both, alike but for what a finger needs", () => {
    const web = onWeb(props);
    const phone = onPhone(props);
    expect(partsOnWeb(sendButtonLook, web)).toEqual(draws);
    expect(partsOnPhone(sendButtonLook, phone)).toEqual(draws);
    const drawn = drawnAlike(sendButtonLook, web, phone, undefined, {
      by: "touch",
    });
    expect(drawn.onWeb).toEqual(drawn.onPhone);
  });

  it("draws the composer's symbol for what it does", () => {
    const symbol =
      props.glyph === "stop"
        ? []
        : [composerAnatomy.glyph[props.glyph ?? "send"]];
    expect(
      onWeb(props)
        .findAll(({ props: { "data-symbol": name } }) => name)
        .map((at) => at.props["data-symbol"]),
    ).toEqual(symbol);
  });

  it("says its reason to a screen reader on both", () => {
    const web = onWeb(props);
    const button = web.findByType("button").props;
    const pressable = onPhone(props).findByType(Pressable).props;
    expect(button["aria-label"]).toBe(props.label);
    expect(pressable.accessibilityLabel).toBe(props.label);
    expect(button["aria-disabled"]).toBe(props.ready === false);
    expect(pressable.accessibilityState.disabled).toBe(props.ready === false);
    expect(pressable.accessibilityHint).toBe(props.why);
    const why = web
      .findAllByType("span")
      .find(({ props: { hidden } }) => hidden);
    expect(button["aria-describedby"]).toBe(why?.props.id);
    expect(why?.children[0]).toBe(props.why);
  });
});

it("is a control across beside a pointer, and the bar's own button to a finger", () => {
  expect(sendButtonLook.parts.frame.base.width).toBe("control");
  expect(composerAnatomy.control).toBe(size.control);
  expect(
    styleOnPhone(sendButtonLook, onPhone({ label: "Send" }), "frame"),
  ).toMatchObject({
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
  });
});

it("is grey while it can't send, and no press changes that", () => {
  const { style } = onPhone({ label: "Send", ready: false }).findByType(
    Pressable,
  ).props;
  for (const pressed of [false, true])
    expect(StyleSheet.flatten(style({ pressed }))).toMatchObject({
      backgroundColor: color.fillControl,
    });
});

it("leaves the caret in the box when a mouse presses it", () => {
  const preventDefault = vi.fn();
  onWeb({ label: "Send", ready: true })
    .findByType("button")
    .props.onMouseDown({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
});

describe("a press while it can't send", () => {
  it("reaches its owner, who can say why", () => {
    const press = vi.fn();
    const props = { label: "Send", ready: false, why: "Not yet" };
    onWeb({ ...props, why: null }, press)
      .findByType("button")
      .props.onClick();
    const { onPress, disabled } = onPhone(props, press).findByType(
      Pressable,
    ).props;
    onPress();
    expect(press).toHaveBeenCalledTimes(2);
    // React Native would read `disabled` over `accessibilityState`.
    expect(disabled).toBeUndefined();
  });

  it("does nothing on the phone where there is nothing to say", () => {
    expect(
      onPhone({ label: "Send", ready: false, inert: true }).findByType(
        Pressable,
      ).props.disabled,
    ).toBe(true);
  });
});

it("offers what holding it does to a screen reader", () => {
  const hold = vi.fn();
  const { accessibilityActions, onAccessibilityAction } = draw(PhoneSend, {
    label: "Send",
    onPress: vi.fn(),
    onLongPress: hold,
    longPressLabel: "Send later",
  }).findByType(Pressable).props;
  expect(accessibilityActions).toEqual([
    { name: "longpress", label: "Send later" },
  ]);
  onAccessibilityAction({ nativeEvent: { actionName: "longpress" } });
  expect(hold).toHaveBeenCalledOnce();
});
