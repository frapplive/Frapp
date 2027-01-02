import { color, size } from "@repo/theme/phone";
import { createElement } from "react";
import { Pressable, Text } from "react-native";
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
import { FieldControlProvider as PhoneField } from "../field-control/field-control.phone";
import { FieldControlProvider as WebField } from "../field-control/field-control.web";
import { type Live, LIVE } from "../look/look";
import { FOCUS_CLASS } from "../focus/focus.web";
import { buttonLook } from "../button/button.look";
import { OnPlateProvider, type PlateSide } from "../stands-on/stands-on";
import { PLATE_FOCUS_CLASSES } from "../stands-on/stands-on.web";
import { pickerPillLook } from "./picker-pill.look";
import type { PickerPillSaid } from "./picker-pill.model";
import { PickerPill as PhonePill } from "./picker-pill.phone";
import { pickerPillStates } from "./picker-pill.states";
import { PickerPill as WebPill } from "./picker-pill.web";

type Said = PickerPillSaid & { size?: "small" };

const web = (said: Said, plate: PlateSide | null = null) =>
  draw(OnPlateProvider, {
    value: plate,
    children: createElement(WebPill, { size: "small", ...said }),
  });
const phone = (
  said: Said,
  plate: PlateSide | null = null,
  pressed: { held?: boolean; onPress?: () => void } = {},
) =>
  draw(OnPlateProvider, {
    value: plate,
    children: createElement(PhonePill, {
      size: "small",
      onPress: vi.fn(),
      ...said,
      ...pressed,
    }),
  });
const pillOf = (said: Said) =>
  styleOnPhone(pickerPillLook, phone(said), "pill");

describe.each(Object.entries(pickerPillStates))(
  "%s",
  (_, { props, draws, words: shown, name }) => {
    it("draws its parts and its words, and says what it picks, on both", () => {
      const onWeb = web(props);
      const onPhone = phone(props);
      expect(partsOnWeb(pickerPillLook, onWeb)).toEqual(draws);
      expect(partsOnPhone(pickerPillLook, onPhone)).toEqual(draws);
      expect(words(onWeb)).toEqual([shown]);
      expect(words(onPhone)).toEqual([shown]);
      expect(onWeb.findByType("button").props["aria-label"]).toBe(name);
      expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(name);
    });

    it.each([null, "rest", "night", "day"] as const)(
      "is in one look on both, on a page and on a plate: %s",
      (plate) => {
        const alike = (live?: Live) =>
          drawnAlike(
            pickerPillLook,
            web(props, plate),
            phone(props, plate, { held: live === "open" }),
            live,
          );
        for (const live of [undefined, "press", "open"] as const)
          expect(alike(live).onWeb).toEqual(alike(live).onPhone);
      },
    );

    it("answers a pointer and a press, unless it is off", () => {
      const at = (live?: Live) =>
        JSON.stringify(
          drawnAlike(pickerPillLook, web(props), phone(props), live).onWeb,
        );
      for (const live of LIVE.filter((one) => /hover|press|open/.test(one)))
        expect(at(live) !== at()).toBe(!props.disabled);
    });
  },
);

it("has no fill until something is picked, and is no bigger for its edge", () => {
  const value = pillOf({ shown: "Name" });
  const empty = pillOf({ shown: null, placeholder: "Add a role" });
  expect(value).toMatchObject({
    backgroundColor: color.fillControl,
    borderColor: color.clear,
  });
  expect(empty).toMatchObject({
    backgroundColor: color.clear,
    borderColor: color.controlEdge,
    borderStyle: "dashed",
  });
  expect(empty.borderWidth).toBe(value.borderWidth);
  expect(pillOf({ shown: null, warn: true }).borderColor).toBe(color.warnEdge);
});

it("shortens its words rather than run past what it is in, on both", () => {
  const said = { shown: "Recruitment and Membership Education" };
  // The page's layout is a browser's: what lets the pill give way is here.
  expect(pickerPillLook.parts.pill.base).toMatchObject({
    flexShrink: 1,
    maxWidth: "full",
  });
  expect(pillOf(said)).toMatchObject({ flexShrink: 1, maxWidth: "100%" });
  const inside = web(said).findAllByType("span");
  expect(inside[0]!.props.className).toContain("fr:truncate");
  expect(phone(said).findByType(Text).props.numberOfLines).toBe(1);
});

it("takes the name and the error of the field it is in", () => {
  const onWeb = draw(WebField, {
    value: {
      id: "ends",
      labelId: "ends-label",
      label: "Ends",
      describedBy: "ends-error",
      invalid: true,
    },
    children: createElement(WebPill, { shown: "Friday" }),
  }).findByType("button");
  expect(onWeb.props).toMatchObject({
    id: "ends",
    "aria-labelledby": "ends-label ends-value",
    "aria-describedby": "ends-error",
    "aria-invalid": true,
  });
  const onPhone = draw(PhoneField, {
    value: {
      labelId: "ends-label",
      label: "Ends",
      error: "Pick a later day",
      invalid: true,
    },
    children: createElement(PhonePill, { shown: "Friday", onPress: vi.fn() }),
  });
  expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(
    "Ends, Friday, Pick a later day",
  );
  expect(styleOnPhone(pickerPillLook, onPhone, "pill").borderColor).toBe(
    color.badEdge,
  );
});

it("opens on a press, says that it is open, and answers across 44", () => {
  const onPress = vi.fn();
  const said = { shown: "Name", label: "Sort by" };
  const at = (held: boolean) =>
    phone(said, null, { held, onPress }).findByType(Pressable).props;
  const press = at(false).onPress;
  act(() => press());
  expect(onPress).toHaveBeenCalledOnce();
  expect(at(false).accessibilityState.expanded).toBe(false);
  expect(at(true).accessibilityState.expanded).toBe(true);
  const { top, bottom } = at(false).hitSlop;
  expect(size.controlSmall + top + bottom).toBeGreaterThanOrEqual(size.touch);
  const off = phone({ ...said, disabled: true }).findByType(Pressable);
  expect(off.props.disabled).toBe(true);
  expect(
    web({ ...said, disabled: true }).findByType("button").props.disabled,
  ).toBe(true);
});

it("shows the keyboard's focus in the ring that can be seen where it stands", () => {
  const ring = (plate: PlateSide | null) =>
    web({ shown: "Chairs" }, plate).findByType("button").props.className;
  expect(ring(null)).toContain(FOCUS_CLASS);
  for (const side of ["rest", "night", "day"] as const)
    expect(ring(side)).toContain(PLATE_FOCUS_CLASSES[side]);
});

it("starts its words where a button of its size does", () => {
  const pill = pickerPillLook.parts.pill;
  const button = buttonLook.parts.frame;
  // Its own size is a button's small one, and its `base` a button's own.
  expect([
    pill.base.paddingLeft,
    pill.when?.size?.base?.paddingLeft,
    pill.when?.size?.large?.paddingLeft,
  ]).toEqual([
    button.when?.size?.small?.paddingLeft,
    button.base.paddingLeft,
    button.when?.size?.large?.paddingLeft,
  ]);
});
