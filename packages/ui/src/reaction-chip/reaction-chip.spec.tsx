import { createElement, type ReactElement } from "react";
import { Pressable, StyleSheet } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, styleOnPhone, words } from "../../testing/parts";
import { HoverWord } from "../hover-word/hover-word.web";
import { reactionChipLook } from "./reaction-chip.look";
import {
  ReactionAdd as PhoneAdd,
  ReactionChip as PhoneChip,
  ReactionRow as PhoneRow,
  ReactionTotal as PhoneTotal,
} from "./reaction-chip.phone";
import { reactionChipStates } from "./reaction-chip.states";
import {
  ReactionAdd as WebAdd,
  ReactionChip as WebChip,
  ReactionRow as WebRow,
  ReactionTotal as WebTotal,
} from "./reaction-chip.web";

// A press closes the hover word, which reads the window.
beforeEach(() => vi.stubGlobal("window", globalThis));
afterEach(() => vi.unstubAllGlobals());

const alike = (web: ReactTestInstance, phone: ReactTestInstance) => {
  const { onWeb, onPhone } = drawnAlike(reactionChipLook, web, phone);
  // How far over a bubble the row lies is each drawing's own.
  const plain = (parts: typeof onWeb | typeof onPhone) =>
    parts.map(([part, style]) =>
      part === "row"
        ? [part, { ...(style as object), marginTop: 0 }]
        : [part, style],
    );
  expect(plain(onWeb)).toEqual(plain(onPhone));
  return onWeb.map(([part]) => part);
};
const who = "Reacted by You and Alex";

describe.each(Object.entries(reactionChipStates))("%s", (_, chip) => {
  const both = () => {
    const press = vi.fn();
    return {
      press,
      web: draw(WebChip, { ...chip, who, onClick: press }),
      phone: draw(PhoneChip, { ...chip, onPress: press }),
    };
  };

  it("looks and reads alike on both", () => {
    const { web, phone } = both();
    expect(alike(web, phone)).toEqual(["chip", "says", "says"]);
    expect(words(web)).toEqual([chip.emoji, String(chip.count)]);
    // The phone draws the emoji as a picture.
    expect(words(phone)).toEqual([String(chip.count)]);
    const button = web.findByType("button").props;
    const press = phone.findByType(Pressable).props;
    expect(button["aria-label"]).toBe(chip.label);
    expect(press.accessibilityLabel).toBe(chip.label);
    expect(button["aria-pressed"]).toBe(chip.mine);
    expect(press.accessibilityState).toEqual({
      selected: chip.mine,
      disabled: !chip.enabled,
    });
    expect(web.findByType(HoverWord).props.word).toBe(who);
  });

  it("takes a press only where the member can react", () => {
    const { web, phone, press } = both();
    expect(web.findByType("button").props.disabled).toBe(!chip.enabled);
    const at = phone.findByType(Pressable).props;
    expect(at.disabled).toBe(!chip.enabled);
    at.onPress?.();
    expect(press).toHaveBeenCalledTimes(chip.enabled ? 1 : 0);
  });

  it("lights under a finger, unless its color is already yours", () => {
    const { phone } = both();
    const { style } = phone.findByType(Pressable).props;
    const fill = (pressed: boolean) =>
      StyleSheet.flatten(style({ pressed })).backgroundColor;
    expect(fill(true) === fill(false)).toBe(chip.mine || !chip.enabled);
  });

  it("says who reacted on a long press, even where it can't be pressed", () => {
    const see = vi.fn();
    const at = draw(PhoneChip, {
      ...chip,
      onPress: vi.fn(),
      onLongPress: see,
    }).findByType(Pressable).props;
    expect(at.disabled).toBe(false);
    at.onLongPress();
    expect(see).toHaveBeenCalledOnce();
  });
});

describe("the row", () => {
  const add = (label: string) => ({ label, onPress: vi.fn() });
  const rows = (props: { overlap?: boolean; own?: boolean }) => {
    const row = (one: ReactElement, two: ReactElement) => ({
      ...props,
      children: [one, two],
    });
    return {
      web: draw(
        WebRow,
        row(
          createElement(WebAdd, { key: 1, label: "Add" }),
          createElement(WebAdd, { key: 2, label: "Add" }),
        ),
      ),
      phone: draw(
        PhoneRow,
        row(
          createElement(PhoneAdd, { key: 1, ...add("Add") }),
          createElement(PhoneAdd, { key: 2, ...add("Add") }),
        ),
      ),
    };
  };

  it("stands under the words, on the speaker's side", () => {
    const { web, phone } = rows({});
    expect(alike(web, phone)).toEqual(["row", "chip", "chip"]);
    const own = rows({ own: true });
    alike(own.web, own.phone);
    expect(
      styleOnPhone(reactionChipLook, own.phone, "row").justifyContent,
    ).toBe("flex-end");
  });

  it("rides a bubble's corner, each chip on a base the bubble doesn't show through", () => {
    const { web, phone } = rows({ overlap: true });
    expect(alike(web, phone)).toEqual(["row", "base", "chip", "base", "chip"]);
    expect(styleOnPhone(reactionChipLook, phone, "row").marginTop).toBe(-8);
  });

  it("keeps no place on it for an add button that isn't there", () => {
    const only = (chip: ReactElement) => ({
      overlap: true,
      children: [[chip], null],
    });
    const web = draw(
      WebRow,
      only(createElement(WebAdd, { key: 1, label: "Add" })),
    );
    const phone = draw(
      PhoneRow,
      only(createElement(PhoneAdd, { key: 1, ...add("Add") })),
    );
    expect(alike(web, phone)).toEqual(["row", "base", "chip"]);
  });
});

it("draws another app's total with nothing to press", () => {
  const total = {
    emoji: ":pepe_laugh:",
    count: 2,
    label: "2 reacted with :pepe_laugh:",
  };
  const web = draw(WebTotal, total);
  const phone = draw(PhoneTotal, total);
  expect(alike(web, phone)).toEqual(["chip", "says", "says"]);
  expect(words(phone)).toEqual(words(web));
  expect(phone.findAllByType(Pressable)).toHaveLength(0);
  expect(web.findAllByType("button")).toHaveLength(0);
  expect(words(web)).toEqual([":pepe_laugh:", "2"]);
  expect(web.findByProps({ role: "img" }).props["aria-label"]).toContain("2");
});
