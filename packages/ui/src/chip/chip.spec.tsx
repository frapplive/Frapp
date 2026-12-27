import { color, size } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { REACH_CLASS } from "../focus/focus.web";
import { chipLook } from "./chip.look";
import type { ChipProps } from "./chip.model";
import { Chip as PhoneChip } from "./chip.phone";
import { chipStates } from "./chip.states";
import { Chip as WebChip } from "./chip.web";

const web = (props: ChipProps) => draw(WebChip, props);
const phone = (props: ChipProps) => draw(PhoneChip, props);

describe.each(Object.entries(chipStates))("%s", (_, { props, draws }) => {
  it("draws its parts and its words, the same on both", () => {
    const onWeb = web(props);
    const onPhone = phone(props);
    expect(partsOnWeb(chipLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(chipLook, onPhone)).toEqual(draws);
    const said = [props.about, props.label, props.count, props.offer].flatMap(
      (word) => (word === undefined ? [] : [String(word)]),
    );
    expect(words(onWeb).map(String)).toEqual(said);
    expect(words(onPhone).map(String)).toEqual(said);
  });

  it("wears the same colors on both", () => {
    const colors = (parts: ReturnType<typeof drawnAlike>["onWeb"]) =>
      parts.map(([part, style]) => {
        const {
          backgroundColor,
          borderColor,
          color: ink,
        } = style as Record<string, unknown>;
        return [part, backgroundColor, borderColor, ink];
      });
    // A tint is a chapter's own color, which no look names.
    const plain = { ...props, tint: undefined };
    const { onWeb, onPhone } = drawnAlike(chipLook, web(plain), phone(plain));
    expect(colors(onWeb)).toEqual(colors(onPhone));
  });
});

const seen = (state: string, part = "frame") =>
  styleOnPhone(chipLook, phone(chipStates[state]!.props), part);

it("squares a fact, and draws a control as tall as a finger wants", () => {
  expect(seen("a fact").height).toBe(size.chip);
  for (const state of ["a filter that is off", "someone picked"])
    expect(seen(state).height).toBe(size.controlSmall);
});

it("draws a wrong value red, edge and words", () => {
  expect(seen("picked, and wrong").borderColor).toBe(color.bad);
  expect(seen("picked, and wrong", "label").color).toBe(color.bad);
  expect(seen("someone picked", "label").color).toBe(color.text);
});

it("wears a role's own color on its edge and its words, on both", () => {
  const { props } = chipStates["a role in its own color"]!;
  expect(seen("a role in its own color").borderColor).toBe(props.tint);
  expect(seen("a role in its own color", "label").color).toBe(props.tint);
  const [frame, label] = web(props).findAllByType("span");
  expect(frame!.props.style).toEqual({ borderColor: props.tint });
  expect(label!.props.style).toEqual({ color: props.tint });
  // One that is wrong is red whatever its color.
  const wrong = { ...props, wrong: true, onRemove: () => undefined };
  expect(web(wrong).findAllByType("span")[0]!.props.style).toBeUndefined();
});

describe("a press", () => {
  const click = { currentTarget: null };

  it("turns a filter, which says whether it is on", () => {
    vi.stubGlobal("document", { activeElement: undefined });
    const onPress = vi.fn();
    const props = { label: "Mentions", onPress, pressed: true };
    const button = web(props).findByType("button");
    expect(button.props["aria-pressed"]).toBe(true);
    act(() => button.props.onClick(click));
    const pressable = phone(props).findByType(Pressable);
    expect(pressable.props.accessibilityState).toEqual({ selected: true });
    act(() => pressable.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("adds what is offered, by the name both say", () => {
    vi.stubGlobal("document", { activeElement: undefined });
    const onPress = vi.fn();
    const props = { label: "Alumni", count: 62, offer: "Add", onPress };
    const button = web(props).findByType("button");
    act(() => button.props.onClick(click));
    const pressable = phone(props).findByType(Pressable);
    expect(pressable.props.accessibilityLabel).toBe("Alumni 62 Add");
    act(() => pressable.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("on the cross takes the value away, and is recorded by the chip's name", () => {
    vi.stubGlobal("document", { activeElement: undefined });
    const onRemove = vi.fn();
    const props = {
      label: "Jordan Ellis",
      onRemove,
      removeLabel: "Remove Jordan Ellis",
      track: "task-form: who",
    };
    const button = web(props).findByType("button");
    expect(button.props["aria-label"]).toBe("Remove Jordan Ellis");
    act(() => button.props.onClick(click));
    const pressable = phone(props).findByType(Pressable);
    expect(pressable.props.accessibilityLabel).toBe("Remove Jordan Ellis");
    act(() => pressable.props.onPress());
    expect(onRemove).toHaveBeenCalledTimes(2);
    for (const { props: said } of [button, pressable])
      expect(Object.values(said)).toContain("task-form: who: remove");
  });

  it("that turns a filter on is recorded by the chip's name", () => {
    const props = { label: "Social", onPress: vi.fn(), track: "events: type" };
    for (const { props: said } of [
      web(props).findByType("button"),
      phone(props).findByType(Pressable),
    ])
      expect(Object.values(said)).toContain("events: type");
  });
});

/** The boxes are drawn around small things: a finger answers across 44. */
it("answers a finger across the touch size", () => {
  const reach = REACH_CLASS.split(" ");
  for (const [state, across] of [
    ["a filter that is off", size.controlSmall],
    ["someone picked", size.icon],
  ] as const) {
    const { props } = chipStates[state]!;
    const worn = web(props).findByType("button").props.className as string;
    expect(worn.split(" ")).toEqual(expect.arrayContaining(reach));
    const { top, bottom } = phone(props).findByType(Pressable).props.hitSlop;
    expect(across + top + bottom).toBeGreaterThanOrEqual(size.touch);
  }
});

it("cuts a long name, never its count, its offer or its cross", () => {
  const { props } = chipStates["a group picked"]!;
  const label = web(props).findByProps({
    className: "ui-chip-label fr:truncate",
  });
  expect(label.children).toHaveLength(1);
  for (const part of ["count", "remove"])
    expect(seen("a group picked", part).flexShrink ?? 0).toBe(0);
  expect(seen("a group picked", "label").flexShrink).toBe(1);
});
