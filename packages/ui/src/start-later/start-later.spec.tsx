import { color } from "@repo/theme/phone";
import { Pressable, Text } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { startLaterLook } from "./start-later.look";
import { Later as PhoneLater } from "./start-later.phone";
import { startLaterStates } from "./start-later.states";
import { Later as WebLater } from "./start-later.web";

describe.each(Object.entries(startLaterStates))("%s", (_, state) => {
  it("looks alike on both at rest, and goes on where it can", () => {
    const go = vi.fn();
    const web = draw(WebLater, { ...state, onClick: go });
    const phone = draw(PhoneLater, { ...state, onPress: go });
    const { onWeb, onPhone } = drawnAlike(startLaterLook, web, phone);
    // The phone's words take the color web's have from what holds them.
    const ink = styleOnPhone(startLaterLook, phone, "frame").color;
    expect(styleOnPhone(startLaterLook, phone, "words").color).toBe(ink);
    expect(onWeb).toEqual(onPhone);
    expect([said(web), said(phone)]).toEqual([state.label, state.label]);
    const button = web.findByType("button").props;
    const press = phone.findByType(Pressable).props;
    const name = state.track ?? state.label;
    const held = Boolean(state.held);
    expect(button).toMatchObject({
      ...pressAttributes(name, held ? "greyed" : undefined),
      disabled: held,
    });
    expect(press).toMatchObject({
      ...pressTag(name, held ? "greyed" : undefined),
      disabled: held,
      accessibilityState: { disabled: held },
    });
    act(() => {
      button.onClick();
      press.onPress();
    });
    expect(go).toHaveBeenCalledTimes(2);
  });
});

it("is brighter under the pointer and the finger, and never while it can't be done", () => {
  const live = (held: boolean) =>
    draw(WebLater, { label: "Copy link", held, onClick: vi.fn() }).findByType(
      "button",
    ).props.className;
  expect(live(false)).toContain("--hover-words");
  expect(live(true)).not.toContain("--hover-words");
  const words = draw(PhoneLater, { label: "Copy link", onPress: vi.fn() })
    .findByType(Pressable)
    .props.children({ pressed: true });
  const { style } = draw(() => words, {}).findByType(Text).props;
  expect(style.at(-1).color).toBe(color.text);
});

it("leads out of Frapp to a tab of its own, and to mail in this one", () => {
  const link = (href: string) =>
    draw(WebLater, { label: "Write to us", href }).findByType("a").props;
  expect(link("https://example.com")).toMatchObject({
    target: "_blank",
    rel: "noopener noreferrer",
  });
  expect(link("mailto:team@example.com").target).toBeUndefined();
});

it("does its own part of a press that leaves", () => {
  const go = vi.fn();
  const way = { label: "Get Frapp", href: "https://example.com", onClick: go };
  const link = draw(WebLater, way).findByType("a").props;
  act(() => link.onClick());
  expect(go).toHaveBeenCalledOnce();
});

it("starts where the words do beside the house", () => {
  const at = (beside: boolean) =>
    draw(WebLater, { label: "Later", beside, onClick: vi.fn() }).findByType(
      "button",
    ).props.className;
  expect(at(false)).not.toContain("--at-beside");
  expect(at(true)).toContain("--at-beside");
});
