import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, styleOnPhone, words } from "../../testing/parts";
import { color } from "@repo/theme/phone";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { messageLineLook } from "./message-line.look";
import { MessageLine as PhoneLine } from "./message-line.phone";
import { messageLineStates } from "./message-line.states";
import { MessageLine as WebLine } from "./message-line.web";

vi.mock("next/link", () => ({ default: "a" }));

describe.each(Object.entries(messageLineStates))(
  "%s",
  (_, { props, draws }) => {
    it("looks and reads alike on both", () => {
      const web = draw(WebLine, props);
      const phone = draw(PhoneLine, props);
      const { onWeb, onPhone } = drawnAlike(messageLineLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(onWeb.map(([part]) => part)).toEqual(draws);
      const heard = words(web).filter((said) => said !== props.spoken);
      expect(heard).toEqual(words(phone));
    });
  },
);

it("does nothing more while its request is under way", () => {
  const onPress = vi.fn();
  const pending = { label: "Keep", onPress, pending: true };
  const web = draw(WebLine, { actions: [pending] }).findByType("button");
  const phone = draw(PhoneLine, { actions: [pending] }).findByType(Pressable);
  expect(web.props).toMatchObject({
    "aria-disabled": true,
    "aria-busy": true,
    ...pressAttributes("Keep", "busy"),
  });
  expect(phone.props).toMatchObject(pressTag("Keep", "busy"));
  expect(phone.props.accessibilityState).toEqual({
    disabled: true,
    busy: true,
  });
  expect([web.props.onClick, phone.props.onPress]).toEqual([
    undefined,
    undefined,
  ]);
});

it("answers a press, on its word and on its X", () => {
  vi.stubGlobal("window", globalThis);
  const onPress = vi.fn();
  const gone = vi.fn();
  const props = {
    actions: [{ label: "Retry", onPress }],
    dismiss: { label: "Dismiss", onPress: gone },
  };
  const web = draw(WebLine, props).findAllByType("button");
  const phone = draw(PhoneLine, props).findAllByType(Pressable);
  act(() => {
    web.forEach((at) => at.props.onClick({}));
    phone.forEach((at) => at.props.onPress({}));
  });
  expect(onPress).toHaveBeenCalledTimes(2);
  expect(gone).toHaveBeenCalledTimes(2);
});

it("is red where it throws something away", () => {
  const actions = [{ label: "Delete", danger: true, onPress: vi.fn() }];
  const phone = draw(PhoneLine, { actions });
  expect(styleOnPhone(messageLineLook, phone, "label").color).toBe(color.bad);
});

it("is a link where it goes to an address", () => {
  const web = draw(WebLine, {
    says: "Added to the calendar",
    actions: [{ label: "Open", href: "/events?event=1" }],
  });
  expect(web.findByType("a").props.href).toBe("/events?event=1");
});
