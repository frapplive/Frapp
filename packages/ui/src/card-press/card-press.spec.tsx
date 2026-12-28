import { createElement, type ComponentType } from "react";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { FOCUS_CLASS } from "../focus/focus.web";
import { cardPressLook } from "./card-press.look";
import { CardPress as PhonePress } from "./card-press.phone";
import { cardPressStates } from "./card-press.states";
import { CardPress as WebPress, CardRead } from "./card-press.web";

vi.mock("next/link", () => ({ default: "a" }));

const inside = createElement("i", null, "Set up tables");
const web = (props: object = {}) =>
  draw(WebPress as ComponentType<object>, { ...props, children: inside });
const phone = (props: object = {}) =>
  draw(PhonePress as ComponentType<object>, {
    onPress: vi.fn(),
    ...props,
    children: inside,
  });

describe.each(Object.entries(cardPressStates))("%s", (_, props) => {
  it.each([undefined, "press"] as const)("looks alike on both: %s", (live) => {
    const { onWeb, onPhone } = drawnAlike(
      cardPressLook,
      web(props),
      phone(props),
      live,
    );
    expect(onWeb).toHaveLength(1);
    expect(onWeb).toEqual(onPhone);
  });

  it("says all of the card at once, and holds it", () => {
    const button = web(props).findByType("button");
    expect(button.props["aria-label"]).toBe(props.label);
    expect(button.props.className).toContain(FOCUS_CLASS);
    const press = phone(props).findByType(Pressable);
    expect(press.props.accessibilityLabel).toBe(props.label);
    expect(press.props.accessibilityRole).toBe("button");
    expect(words(button)).toEqual(words(press));
  });
});

it("is a link on web where it goes somewhere", () => {
  const root = web({ label: "Chapter meeting", href: "/events" });
  expect(root.findAllByType("button")).toHaveLength(0);
  expect(root.findByType("a").props.href).toBe("/events");
});

it("fills under the pointer only for a line of a card", () => {
  const filled = (lights: boolean) =>
    web({ label: "Aye, 21", lights }).findByType("button").props.className;
  expect(filled(true)).toContain("--hover-fill");
  expect(filled(false)).not.toContain("--hover-fill");
});

it("stays pressed under its own menu, and looks pressed only if it does something", () => {
  const faint = (props: object) =>
    styleOnPhone(cardPressLook, phone(props), "frame").opacity;
  expect(faint({ held: true })).toBeLessThan(1);
  expect(faint({})).toBeUndefined();
  const idle = phone({ onPress: undefined }).findByType(Pressable);
  const [style] = idle.props.style({ pressed: true });
  expect(style.opacity).toBeUndefined();
});

it("reads as one thing where there is nothing to press", () => {
  const read = draw(CardRead, { label: "Set up tables", children: inside });
  expect(read.findAllByType("button")).toHaveLength(0);
  expect(read.findByProps({ role: "group" }).props["aria-label"]).toBe(
    "Set up tables",
  );
  expect(partsOnPhone(cardPressLook, phone())).toEqual(["frame"]);
});
