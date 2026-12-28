import { accent, color, size, space } from "@repo/theme/phone";
import { createElement, type ComponentType } from "react";
import { Dimensions, Pressable, StyleSheet, View } from "react-native";
import { act } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { BrandMark as PhoneMark } from "../brand-mark/brand-mark.phone";
import { BrandMark as WebMark } from "../brand-mark/brand-mark.web";
import { REACH_CLASS } from "../focus/focus.web";
import { commitHaptic } from "../haptics/haptics.phone";
import { HoverWords } from "../hover-word/hover-word.web";
import { PaneHeaderFoldContext } from "../pane-fold/pane-fold.web";
import { OnBarProvider, OnHouseProvider } from "../stands-on/stands-on";
import { BAR_EDGE } from "../stands-on/stands-on.phone";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { buttonLook } from "./button.look";
import type { ButtonProps, ButtonStands } from "./button.model";
import { Button as PhoneButton } from "./button.phone";
import { buttonStates } from "./button.states";
import { Button as WebButton, ButtonLink } from "./button.web";

vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

const presses = vi.fn();
const textAt = (fontScale: number) =>
  Dimensions.set({ window: { width: 393, height: 852, scale: 3, fontScale } });
beforeEach(() => {
  vi.clearAllMocks();
  textAt(1);
});

type Sized = ButtonProps & { size?: "small" | "large" | "stage" | "answer" };

/** A greyed button's word floats, so web's stands in the window's provider. */
const web = (props: Sized, { onHouse = false }: ButtonStands = {}) =>
  draw(HoverWords, {
    children: createElement(
      OnHouseProvider,
      { value: onHouse },
      createElement(WebButton, { ...props, onClick: presses }),
    ),
  });
const phone = (
  props: Sized,
  { onHouse = false }: ButtonStands = {},
  bar: "own" | "share" | null = null,
) =>
  draw(
    OnBarProvider as ComponentType<{ value: typeof bar }>,
    {
      value: bar,
      children: createElement(
        OnHouseProvider,
        { value: onHouse },
        createElement(PhoneButton, { ...props, onPress: presses }),
      ),
    } as { value: typeof bar },
  );

const onPhone = (props: Sized, part = "frame") =>
  styleOnPhone(buttonLook, phone(props), part);

describe.each(Object.entries(buttonStates))(
  "%s",
  (_, { props, stands, draws, symbols = [], marks = [] }) => {
    it("draws its parts, its words and its symbols, the same on both", () => {
      const drawnWeb = web(props, stands);
      const drawnPhone = phone(props, stands);
      expect(partsOnWeb(buttonLook, drawnWeb)).toEqual(draws);
      expect(partsOnPhone(buttonLook, drawnPhone)).toEqual(draws);
      const said = [props.label, props.count].flatMap((word) =>
        word === undefined ? [] : [String(word)],
      );
      expect(words(drawnPhone).map(String)).toEqual(said);
      // The reason is there too, hidden, for a screen reader.
      expect(words(drawnWeb).map(String)).toEqual([
        ...said,
        ...(props.unmet ? [props.unmet] : []),
      ]);
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(drawnWeb.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(drawnPhone.findAllByType(PhoneSymbol))).toEqual(symbols);
      expect(names(drawnWeb.findAllByType(WebMark))).toEqual(marks);
      expect(names(drawnPhone.findAllByType(PhoneMark))).toEqual(marks);
    });

    it("is one look on both, at one size", () => {
      // Each side has a size of its own when none is said: 36 and 44.
      const sized = { ...props, size: props.size ?? "large" } as const;
      const { onWeb, onPhone: drawn } = drawnAlike(
        buttonLook,
        web(sized, stands),
        phone(sized, stands),
      );
      expect(drawn).toEqual(onWeb);
    });

    it("answers a press the same on both, and, held back, not at all", () => {
      const sized = { ...props, size: props.size ?? "large" } as const;
      const drawn = [web(sized, stands), phone(sized, stands)] as const;
      const rest = drawnAlike(buttonLook, ...drawn).onWeb;
      const pressed = drawnAlike(buttonLook, ...drawn, "press");
      expect(pressed.onPhone).toEqual(pressed.onWeb);
      if (props.unmet || props.pending) expect(pressed.onWeb).toEqual(rest);
      else expect(pressed.onWeb).not.toEqual(rest);
    });

    it("does its work on a press, or, held back, nothing", () => {
      const held = Boolean(props.unmet) || Boolean(props.pending);
      const press = { preventDefault: () => undefined };
      const button = web(props, stands).findByType("button");
      // Greyed, web's says why, which needs a page to float over:
      // `apps/web/frapp/ui/button.spec.tsx`.
      if (!props.unmet) act(() => button.props.onClick(press));
      const pressable = phone(props, stands).findByType(Pressable);
      act(() => pressable.props.onPress(press));
      expect(presses).toHaveBeenCalledTimes(held ? 0 : 2);
      expect(button.props["aria-busy"]).toBe(props.pending);
      expect(pressable.props.accessibilityState).toMatchObject({
        disabled: held,
        busy: props.pending ?? false,
      });
      expect(pressable.props.accessibilityHint).toBe(props.unmet);
    });
  },
);

it("is a finger's height on the phone and a pointer's on web, both 44 to a touch", () => {
  expect(onPhone({ label: "Save" }).height).toBe(size.touch);
  expect(onPhone({ label: "Save", size: "small" }).height).toBe(
    size.controlSmall,
  );
  const { className } = web({ label: "Save" }).findByType("button").props;
  expect(className).not.toContain("--size-");
  for (const name of REACH_CLASS.split(" ")) expect(className).toContain(name);
  const small = phone({ label: "Save", size: "small" }).findByType(Pressable);
  expect(small.props.hitSlop).toMatchObject({ top: 6, bottom: 6 });
});

/** What web's button wears under the pointer, or with what it opens open. */
const whileOnWeb = (props: Sized, live?: "hover" | "open") =>
  drawnAlike(buttonLook, web(props), phone(props), live).onWeb[0];

it("answers a pointer, and shows that what it opens is open", () => {
  for (const variant of [
    "main",
    "accent",
    "quiet",
    "danger",
    "quietOk",
    "quietDanger",
    "plain",
  ] as const) {
    const props = { label: "a", variant };
    const rest = whileOnWeb(props);
    expect(whileOnWeb(props, "hover")).not.toEqual(rest);
    // A filled one that is on, as the answer that was picked, keeps its fill.
    const fills = ["main", "accent", "danger"].includes(variant);
    if (fills) expect(whileOnWeb(props, "open")).toEqual(rest);
    else expect(whileOnWeb(props, "open")).not.toEqual(rest);
  }
});

it("one whose thing is on keeps the chapter's color as it is used", () => {
  const props = { label: "Upvoted", variant: "quietOn" } as const;
  const rest = whileOnWeb(props);
  expect(whileOnWeb(props, "hover")).toEqual(rest);
  expect(whileOnWeb(props, "open")).toEqual(rest);
  const open = draw(PhoneButton, {
    ...props,
    menuOpen: true,
    onPress: presses,
  });
  expect(styleOnPhone(buttonLook, open, "frame").backgroundColor).toBe(
    accent.subtleBg,
  );
});

it("says whether what it folds open is open, with no arrow", () => {
  const drawn = (unfolded?: boolean) =>
    draw(PhoneButton, { label: "3 sources", unfolded, onPress: presses });
  const said = (at: ReturnType<typeof drawn>) =>
    at.findByType(Pressable).props.accessibilityState.expanded;
  expect([undefined, false, true].map((at) => said(drawn(at)))).toEqual([
    undefined,
    false,
    true,
  ]);
  const fill = (at: ReturnType<typeof drawn>) =>
    styleOnPhone(buttonLook, at, "frame").backgroundColor;
  expect(fill(drawn(false))).toBe(fill(drawn()));
  expect(fill(drawn(true))).toBe(color.fillControlPressed);
  expect(drawn(true).findAllByType(PhoneSymbol)).toEqual([]);
});

it("fills its column when it is wide, and shares the bar with another", () => {
  const props = { label: "Continue" };
  const isWide = (at: Sized) =>
    web(at)
      .findByType("button")
      .props.className.split(" ")
      .includes("fr:w-full");
  expect([isWide(props), isWide({ ...props, wide: true })]).toEqual([
    false,
    true,
  ]);
  const stands = (at: Sized, bar?: "share") =>
    StyleSheet.flatten(phone(at, {}, bar).findAllByType(View)[0]!.props.style);
  expect(stands(props)).not.toHaveProperty("alignSelf");
  expect(stands({ ...props, wide: true })).toMatchObject({
    alignSelf: "stretch",
  });
  expect(stands(props, "share")).toMatchObject({ flexGrow: 1 });
});

it("wears what it is for, and answers a press in the same color", () => {
  const down = (props: Sized) =>
    phone(props).findByType(Pressable).props.style({ pressed: true });
  const flat = (props: Sized) =>
    Object.assign({}, ...[down(props)].flat(3)) as { backgroundColor: string };
  expect(onPhone({ label: "a", variant: "main" }).backgroundColor).toBe(
    color.mainButton,
  );
  expect(onPhone({ label: "a", variant: "accent" }).backgroundColor).toBe(
    accent.primary,
  );
  expect(flat({ label: "a", variant: "main" }).backgroundColor).toBe(
    color.mainButtonPressed,
  );
  for (const variant of ["quiet", "quietOn", "quietOk", "quietDanger"] as const)
    expect(flat({ label: "a", variant }).backgroundColor).toBe(
      color.fillControlPressed,
    );
  // One held back doesn't answer.
  expect(
    flat({ label: "a", variant: "main", unmet: "Add a title" }).backgroundColor,
  ).toBe(color.mainButtonOff);
});

it("held back keeps its fill and its place, and its words can be read (#6924)", () => {
  const quiet = { label: "Resend", pending: true };
  expect(onPhone(quiet)).toMatchObject({
    backgroundColor: color.fillControl,
    height: size.touch,
  });
  expect(onPhone(quiet, "label").color).toBe(color.textFaint);
  expect(color.textFaint).not.toBe(color.textOff);
});

it("only the press that does the thing is felt", () => {
  const pressed = (props: Sized) => {
    const pressable = phone(props).findByType(Pressable);
    act(() => pressable.props.onPress({}));
  };
  pressed({ label: "Edit" });
  pressed({ label: "Create event", variant: "main", unmet: "Add a title" });
  expect(commitHaptic).not.toHaveBeenCalled();
  pressed({ label: "Create event", variant: "main" });
  pressed({ label: "Delete", variant: "danger" });
  expect(commitHaptic).toHaveBeenCalledTimes(2);
});

it("in the phone's bar is one of the bar's, its main one in the chapter's color", () => {
  const inBar = (props: Sized) =>
    styleOnPhone(buttonLook, phone(props, {}, "own"), "frame");
  expect(inBar({ label: "Save", variant: "main" })).toMatchObject({
    backgroundColor: accent.primary,
    height: size.barControl,
  });
  // Words alone start where the title over them does, past the bar's margin.
  expect(inBar({ label: "Cancel", variant: "plain" }).paddingLeft).toBe(
    space[5] - BAR_EDGE,
  );
});

it("says the longer name where its words are short", () => {
  const props = { label: "Edit", says: "Edit Formal", track: "event: edit" };
  expect(web(props).findByType("button").props["aria-label"]).toBe(
    "Edit Formal",
  );
  expect(phone(props).findByType(Pressable).props.accessibilityLabel).toBe(
    "Edit Formal",
  );
});

it("in a web header folded tight is its symbol, still named by its words", () => {
  const drawn = draw(HoverWords, {
    children: createElement(
      PaneHeaderFoldContext,
      { value: "tight" },
      createElement(WebButton, {
        label: "New event",
        variant: "main",
        foldsTo: "plus",
      }),
    ),
  });
  expect(drawn.findByType(WebSymbol).props.name).toBe("plus");
  expect(drawn.findByType("button").props.className).toContain(
    "ui-button-frame--size-folded",
  );
  expect(words(drawn)).toEqual(["New event"]);
});

it("is a link where it opens an address, drawn the same", () => {
  const props = { label: "Download", variant: "main", size: "small" } as const;
  const link = draw(ButtonLink, { ...props, href: "/get" }).findByType("a");
  expect(link.props.href).toBe("/get");
  expect(link.props.className).toBe(
    web(props).findByType("button").props.className,
  );
});

it("grows with a larger system text size, everywhere but in the bar", () => {
  const frame = (bar: "own" | null) =>
    StyleSheet.flatten(
      phone({ label: "Continue" }, {}, bar)
        .findByType(Pressable)
        .props.style({ pressed: false }),
    );
  const lines = (bar: "own" | null) =>
    phone({ label: "Continue" }, {}, bar).findByProps({ children: "Continue" })
      .props.numberOfLines;
  expect(frame(null).height).toBe(size.controlLarge);
  expect(lines(null)).toBe(1);
  textAt(2);
  expect(frame(null).height).toBe("auto");
  expect(frame(null).minHeight).toBe(size.controlLarge);
  expect(lines(null)).toBe(2);
  expect(frame("own").height).toBe(size.barControl);
  expect(lines("own")).toBe(1);
});
