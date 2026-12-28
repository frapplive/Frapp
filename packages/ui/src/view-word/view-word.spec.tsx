import { paper } from "@repo/theme/paper";
import { accent, color, size } from "@repo/theme/phone";
import { createRef } from "react";
import { Pressable, type View } from "react-native";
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
import type { Live } from "../look/look";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { viewWordLook } from "./view-word.look";
import type { ShownWordSaid } from "./view-word.model";
import { ShownWord as PhoneWord } from "./view-word.phone";
import { viewWordStates } from "./view-word.states";
import { ShownWord as WebWord } from "./view-word.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));
vi.mock("../popover/popover.phone", () => ({ Popover: () => null }));
vi.mock("../sheet/sheet.phone", () => ({
  Sheet: () => null,
  SheetSearch: "SheetSearch",
}));
vi.mock("next/link", () => ({ default: "a" }));

const opens = vi.fn();
const phone = (
  props: ShownWordSaid,
  more: { open?: boolean; onBand?: boolean; waits?: boolean } = {},
) =>
  draw(PhoneWord, {
    ref: createRef<View>(),
    open: false,
    onPress: opens,
    ...props,
    ...more,
  });

describe.each(Object.entries(viewWordStates))(
  "%s",
  (_, { props, draws, says }) => {
    it("draws its parts, its words and what is heard, on both", () => {
      const onWeb = draw(WebWord, props);
      const onPhone = phone(props);
      expect(partsOnWeb(viewWordLook, onWeb)).toEqual(draws);
      expect(partsOnPhone(viewWordLook, onPhone)).toEqual(draws);
      expect(words(onWeb)).toEqual([props.words]);
      expect(words(onPhone)).toEqual([props.words]);
      expect(onWeb.findByType("button").props["aria-label"]).toBe(says);
      expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(says);
    });

    it("is in one look on both, at rest, pressed and open", () => {
      for (const live of [undefined, "press", "open"] as (Live | undefined)[]) {
        const { onWeb, onPhone } = drawnAlike(
          viewWordLook,
          draw(WebWord, props),
          phone(props, { open: live === "open" }),
          live,
        );
        expect(onWeb).toEqual(onPhone);
      }
    });
  },
);

it("is in ink, in the chapter's color while a filter is on, and in the card's on a band", () => {
  const inkOf = (lit: boolean, onBand = false) =>
    styleOnPhone(
      viewWordLook,
      phone({ words: "Mine", label: "Shown", track: "Shown", lit }, { onBand }),
      "word",
    ).color;
  expect(inkOf(false)).toBe(color.text);
  expect(inkOf(true)).toBe(accent.text);
  expect(inkOf(false, true)).toBe(paper.inkLight);
  expect(inkOf(true, true)).toBe(paper.inkLight);
  // Where the color can't say that a filter is on, a symbol does.
  const symbols = (lit: boolean) =>
    phone(
      { words: "Mine", label: "Shown", track: "Shown", lit },
      { onBand: true },
    )
      .findAllByType(PhoneSymbol)
      .map(({ props }) => props.name);
  expect(symbols(true)).toEqual(["filter", "expand"]);
  expect(symbols(false)).toEqual(["expand"]);
});

it("is a touch tall, opens on a press, and marks a view that waits on someone", () => {
  const props = { words: "Schedule", label: "Views", track: "Views" };
  const drawn = phone(props, { waits: true });
  expect(styleOnPhone(viewWordLook, drawn, "word").minHeight).toBe(size.touch);
  expect(partsOnPhone(viewWordLook, drawn)).toContain("waits");
  act(() => drawn.findByType(Pressable).props.onPress());
  expect(opens).toHaveBeenCalledOnce();
  const said = (open: boolean) =>
    phone(props, { open }).findByType(Pressable).props.accessibilityState;
  expect(said(false)).toEqual({ expanded: false });
  expect(said(true)).toEqual({ expanded: true });
});
