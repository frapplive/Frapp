import { accent, color, size } from "@repo/theme/phone";
import { Pressable, StyleSheet } from "react-native";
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
import type { Live } from "../look/look";
import { REACH_CLASS } from "../focus/focus.web";
import { HoverWords } from "../hover-word/hover-word.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { linkButtonLook } from "./link-button.look";
import type { LinkButtonProps } from "./link-button.model";
import { LinkButton as PhoneLink } from "./link-button.phone";
import { linkButtonStates } from "./link-button.states";
import { LinkButton as WebLink } from "./link-button.web";

const presses = vi.fn();
beforeEach(() => void vi.clearAllMocks());

/** A greyed link's word floats, so web's stands in the window's provider. */
const web = (props: LinkButtonProps) =>
  draw(HoverWords, { children: <WebLink {...props} onClick={presses} /> });
const phone = (props: LinkButtonProps) =>
  draw(PhoneLink, { ...props, onPress: presses });
const pressable = (props: LinkButtonProps) =>
  phone(props).findByType(Pressable).props;

describe.each(Object.entries(linkButtonStates))(
  "%s",
  (_, { props, draws, symbols = [] }) => {
    it("draws its parts and its symbols, in one look on both", () => {
      const drawnWeb = web(props);
      const drawnPhone = phone(props);
      expect(partsOnWeb(linkButtonLook, drawnWeb)).toEqual(draws);
      expect(partsOnPhone(linkButtonLook, drawnPhone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(
        linkButtonLook,
        drawnWeb,
        drawnPhone,
      );
      expect(onWeb).toEqual(onPhone);
      // Its words are in the color of its frame, which web inherits.
      const inkOf = (part: string) =>
        styleOnPhone(linkButtonLook, drawnPhone, part).color;
      expect(inkOf("label")).toBe(inkOf("frame"));
      expect(words(drawnPhone)).toEqual([props.label]);
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(drawnWeb.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(drawnPhone.findAllByType(PhoneSymbol))).toEqual(symbols);
    });

    it("answers a pointer and a press, unless there is nothing to do", () => {
      const at = (live?: Live) =>
        drawnAlike(linkButtonLook, web(props), phone(props), live);
      const rest = at().onWeb;
      const off = Boolean(props.disabled || props.pending || props.unmet);
      expect(at("press").onPhone).toEqual(at("press").onWeb);
      for (const live of ["hover", "press"] as const)
        if (off) expect(at(live).onWeb).toEqual(rest);
        else expect(at(live).onWeb).not.toEqual(rest);
    });

    it("answers a finger across 44, and a keyboard", () => {
      const { hitSlop } = pressable(props);
      const line = styleOnPhone(linkButtonLook, phone(props), "label");
      expect(
        Number(line.lineHeight) + hitSlop.top + hitSlop.bottom,
      ).toBeGreaterThanOrEqual(size.touch);
      expect(web(props).findByType("button").props.className).toContain(
        REACH_CLASS,
      );
    });
  },
);

it("is in the chapter's color until it says otherwise", () => {
  const ink = (props: Partial<LinkButtonProps>) =>
    styleOnPhone(linkButtonLook, phone({ label: "Add", ...props }), "frame")
      .color;
  expect(ink({})).toBe(accent.text);
  expect(ink({ opens: true })).toBe(color.textMuted);
  expect(ink({ opens: true, disabled: true })).toBe(color.textOff);
});

it("acts on a press, and doesn't while there is nothing to do", () => {
  const press = (props: Partial<LinkButtonProps>) => {
    const { onPress } = pressable({ label: "Start a vote", ...props });
    act(() => onPress({}));
  };
  press({});
  expect(presses).toHaveBeenCalledTimes(1);
  press({ unmet: "Nobody is ready" });
  expect(presses).toHaveBeenCalledTimes(1);
  const off = { label: "Mark all read", disabled: true };
  expect(pressable(off).disabled).toBe(true);
  expect(web(off).findByType("button").props.disabled).toBe(true);
});

it("says why it can't be done yet", () => {
  const unmet = "Nobody is ready";
  const props = { label: "Start a vote", unmet };
  expect(pressable(props)).toMatchObject({
    accessibilityHint: unmet,
    accessibilityState: { disabled: true },
  });
  const link = phone(props);
  expect(words(link)).not.toContain(unmet);
  act(() => link.findByType(Pressable).props.onPress({}));
  expect(words(link)).toContain(unmet);
  expect(web(props).findByType("button").props["aria-disabled"]).toBe(true);
  expect(words(web(props))).toContain(unmet);
});

it("is underlined at rest where nothing else says it is a press", () => {
  const underlined = { label: "Add your chapter", underlined: true };
  const line = (props: LinkButtonProps) => ({
    web: web(props).findByType("button").props.className.includes("line-under"),
    phone: StyleSheet.flatten(
      phone(props).findByProps({ children: props.label }).props.style,
    ).textDecorationLine,
  });
  expect(line(underlined)).toEqual({ web: true, phone: "underline" });
  expect(line({ label: "Add" })).toEqual({ web: false, phone: undefined });
});

it("keeps its place and says it is busy while it is on its way", () => {
  const busy = { label: "Not me", pending: true };
  expect(pressable(busy)).toMatchObject({
    disabled: true,
    accessibilityState: { disabled: true, busy: true },
  });
  expect(web(busy).findByType("button").props.disabled).toBe(true);
});
