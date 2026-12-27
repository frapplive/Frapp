import { color, radius, size } from "@repo/theme/phone";
import { createElement } from "react";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, styleOnPhone, words } from "../../testing/parts";
import { hoverWordLook } from "./hover-word.look";
import { holdHoverWord, hoverWordRead } from "./hover-word.model";
import { HoverWord, wordPosition } from "./hover-word.phone";
import { hoverWordStates } from "./hover-word.states";

/** Web's needs a page to float over: `apps/web/frapp/ui/hover-word.spec.tsx`. */
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const mark = (said: Parameters<typeof HoverWord>[0]) => draw(HoverWord, said);

describe.each(Object.entries(hoverWordStates))("%s", (_, { said, draws }) => {
  const props = { ...said, children: createElement("Mark") };

  it("is what a screen reader hears, and shows on a tap", () => {
    const drawn = mark(props);
    const pressable = drawn.findByType(Pressable);
    expect(pressable.props.accessibilityLabel).toBe(hoverWordRead(said));
    expect(partsOnPhone(hoverWordLook, drawn)).toEqual([]);
    act(() => pressable.props.onPress());
    expect(partsOnPhone(hoverWordLook, drawn)).toEqual(draws);
    expect(words(drawn)).toEqual(
      [said.word, said.detail].filter((line) => line !== undefined),
    );
    // It leaves by itself.
    act(() => void vi.runAllTimers());
    expect(partsOnPhone(hoverWordLook, drawn)).toEqual([]);
  });
});

it("is dark on light, turned round from the page", () => {
  const drawn = mark({ word: "Late", children: null });
  act(() => drawn.findByType(Pressable).props.onPress());
  expect(styleOnPhone(hoverWordLook, drawn, "bubble").backgroundColor).toBe(
    color.text,
  );
  expect(styleOnPhone(hoverWordLook, drawn, "word").color).toBe(color.ground);
});

it("fails a spec whose word explains instead of naming", () => {
  expect(() =>
    holdHoverWord("You can change this once an officer has approved it."),
  ).toThrow();
  expect(() => holdHoverWord("Required event")).not.toThrow();
  expect(() => holdHoverWord(undefined)).not.toThrow();
});

describe("where it goes", () => {
  const frame = { width: 400, height: 800 };
  const inset = { top: 50, side: 14, gap: 8 };
  const bubble = { width: 100, height: 20 };
  const at = (x: number, y: number) => ({ x, y, width: 28, height: 28 });

  it("is over its control, or under it where there is no room", () => {
    expect(wordPosition(at(200, 300), bubble, frame, inset)).toMatchObject({
      left: 164,
      top: 272,
      below: false,
    });
    expect(wordPosition(at(200, 60), bubble, frame, inset)).toMatchObject({
      top: 96,
      below: true,
    });
  });

  it("stays inside the screen, its arrow still at the control", () => {
    const { left, arrow } = wordPosition(at(370, 300), bubble, frame, inset);
    expect(left + bubble.width).toBe(frame.width - inset.side);
    expect(arrow).toBeLessThanOrEqual(
      bubble.width - radius.hoverWord - size.hoverWordArrow / 2,
    );
  });
});
