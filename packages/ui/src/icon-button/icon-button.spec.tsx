import { accent, color, size } from "@repo/theme/phone";
import { paper } from "@repo/theme/paper";
import { createElement, type ComponentProps } from "react";
import { Pressable, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import type { Live } from "../look/look";
import { REACH_CLASS } from "../focus/focus.web";
import { Glass } from "../glass/glass.phone";
import { HoverWords } from "../hover-word/hover-word.web";
import { OnPlateProvider } from "../stands-on/stands-on";
import { PaneHeaderFoldContext } from "../pane-fold/pane-fold.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { iconButtonLook } from "./icon-button.look";
import { IconButton as PhoneButton } from "./icon-button.phone";
import { iconButtonStates } from "./icon-button.states";
import { IconButton as WebButton } from "./icon-button.web";

/** What a button answers: a pointer, a press, and what it opened. */
const BUTTONS = ["hover", "press", "open"] as const;

const web = (props: ComponentProps<typeof WebButton>) =>
  draw(HoverWords, { children: createElement(WebButton, props) });
const phone = (
  props: Omit<ComponentProps<typeof PhoneButton>, "onPress">,
  onPress = vi.fn(),
) => draw(PhoneButton, { ...props, onPress });

const frame = (props: Parameters<typeof phone>[0]) =>
  styleOnPhone(iconButtonLook, phone(props), "frame");

describe.each(Object.entries(iconButtonStates))(
  "%s",
  (_, { props, off, draws }) => {
    const onWeb = () => web({ ...props, disabled: off });
    const onPhone = () => phone({ ...props, disabled: off });

    it("draws one symbol, and says what it does, the same on both", () => {
      expect(partsOnWeb(iconButtonLook, onWeb())).toEqual(draws);
      expect(partsOnPhone(iconButtonLook, onPhone())).toEqual(draws);
      expect(onWeb().findByType(WebSymbol).props).toMatchObject({
        name: props.symbol,
        filled: props.given,
      });
      expect(onPhone().findByType(PhoneSymbol).props).toMatchObject({
        name: props.symbol,
        filled: props.given,
      });
      expect(onWeb().findByType("button").props["aria-label"]).toBe(
        props.label,
      );
      expect(onPhone().findByType(Pressable).props.accessibilityLabel).toBe(
        props.label,
      );
    });

    it("is one look on both, at one size", () => {
      const size = props.size ?? "large";
      const drawn = drawnAlike(
        iconButtonLook,
        web({ ...props, size, disabled: off }),
        phone({ ...props, size, disabled: off }),
      );
      expect(drawn.onPhone).toEqual(drawn.onWeb);
    });

    it("answers a pointer and a press, the same on both, unless it is off", () => {
      const sized = { ...props, size: props.size ?? "large", disabled: off };
      const at = (live?: Live) =>
        drawnAlike(iconButtonLook, web(sized), phone(sized), live);
      const rest = at().onWeb;
      expect(at("press").onPhone).toEqual(at("press").onWeb);
      for (const live of BUTTONS)
        if (off) expect(at(live).onWeb).toEqual(rest);
        else expect(at(live).onWeb).not.toEqual(rest);
    });
  },
);

const search = { symbol: "search", label: "Search" } as const;

it("answers a touch across 44 whatever it is drawn at", () => {
  expect(frame(search).width).toBe(size.touch);
  const small = phone({ ...search, size: "small" }).findByType(Pressable);
  expect(small.props.hitSlop).toMatchObject({ top: 6, left: 6 });
  const { className } = web(search).findByType("button").props;
  for (const name of REACH_CLASS.split(" ")) expect(className).toContain(name);
});

it("is in the ink of what it stands on, and the chapter's color when on", () => {
  expect(frame(search).color).toBe(color.textMuted);
  expect(frame({ ...search, surface: "card" }).color).toBe(paper.inkLight);
  expect(frame({ ...search, surface: "paper" }).color).toBe(paper.ink);
  expect(frame({ ...search, tone: "on" }).color).toBe(accent.text);
  expect(frame({ ...search, disabled: true }).color).toBe(color.textOff);
});

it("stands on a round of glass over a sky, on the phone", () => {
  expect(phone(search).findAllByType(Glass)).toEqual([]);
  const glass = phone({ ...search, surface: "glass" }).findByType(Glass);
  expect(StyleSheet.flatten(glass.props.style)).toMatchObject({
    width: size.touch,
    height: size.touch,
  });
});

it("looks held while its menu is open, and takes no second press while busy", () => {
  const onPress = vi.fn();
  const more = { symbol: "more", label: "More" } as const;
  expect(frame({ ...more, held: true })).toMatchObject({
    color: color.text,
    backgroundColor: color.fillActive,
  });
  const busy = phone({ ...more, busy: true }, onPress).findByType(Pressable);
  expect(busy.props.onPress).toBeUndefined();
  expect(busy.props.accessibilityState.busy).toBe(true);
  const ready = phone(more, onPress).findByType(Pressable);
  act(() => ready.props.onPress({}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("takes what reads on the end of a plate it stands on", () => {
  const more = { symbol: "more", label: "More" } as const;
  const on = (side: "day" | "night", said = {}) => {
    const button = draw(OnPlateProvider, {
      value: side,
      children: createElement(PhoneButton, { ...more, ...said, onPress() {} }),
    }).findByType(Pressable);
    const symbol = button.findByType(PhoneSymbol);
    return symbol.props.tint;
  };
  const alone = (surface: "paper" | "card") =>
    phone({ ...more, surface }).findByType(PhoneSymbol).props.tint;
  expect(on("day")).toBe(alone("paper"));
  expect(on("night")).toBe(alone("card"));
  expect(alone("paper")).not.toBe(alone("card"));
  // What its caller says still wins.
  expect(on("day", { surface: "card" })).toBe(alone("card"));
});

it("in a web header folded tight is the small square (#7817)", () => {
  const drawn = draw(HoverWords, {
    children: createElement(
      PaneHeaderFoldContext,
      { value: "tight" },
      createElement(WebButton, search),
    ),
  });
  expect(drawn.findByType("button").props.className).toContain(
    "ui-icon-button-frame--size-small",
  );
});
