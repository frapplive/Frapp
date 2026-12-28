import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { newPillLook } from "./new-pill.look";
import { newPillDrawn } from "./new-pill.model";
import { NewPill as PhonePill } from "./new-pill.phone";
import { newPillStates } from "./new-pill.states";
import { NewPill as WebPill } from "./new-pill.web";

describe.each(Object.entries(newPillStates))("%s", (_, state) => {
  it("looks and reads alike on both, each press its own", () => {
    const onJump = vi.fn();
    const onMarkRead = vi.fn();
    const props = { ...state, onJump, onMarkRead };
    const web = draw(WebPill, props);
    const phone = draw(PhonePill, props);
    const { onWeb, onPhone } = drawnAlike(newPillLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(words(phone));
    const [webJump, webRead] = web.findAllByType("button");
    const [phoneJump, phoneRead] = phone.findAllByType(Pressable);
    const { says } = newPillDrawn(state).jump;
    expect(webJump!.props["aria-label"]).toBe(says);
    expect(phoneJump!.props.accessibilityLabel).toBe(says);
    act(() => {
      webJump!.props.onClick({});
      phoneJump!.props.onPress({});
    });
    expect(onJump).toHaveBeenCalledTimes(2);
    expect(onMarkRead).not.toHaveBeenCalled();
    act(() => {
      webRead!.props.onClick({});
      phoneRead!.props.onPress({});
    });
    expect(onMarkRead).toHaveBeenCalledTimes(2);
  });
});

it.each([
  ["up", "arrowUp"],
  ["down", "arrowDown"],
] as const)("points %s at what is new", (direction, symbol) => {
  const pill = { count: 2, direction, onJump: vi.fn(), onMarkRead: vi.fn() };
  expect(
    draw(WebPill, pill).findAll((at) => at.props["data-symbol"] === symbol),
  ).not.toHaveLength(0);
});
