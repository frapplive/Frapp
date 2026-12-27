import { LOCKED_WORDS } from "@repo/validation";
import { createElement } from "react";
import { Pressable } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { FieldControlProvider } from "../field-control/field-control.web";
import { OnPlateProvider } from "../stands-on/stands-on";
import { lockedLook } from "./locked.look";
import type { LockedValueProps } from "./locked.model";
import { LockedHere } from "./locked-here";
import {
  LockedValue as PhoneValue,
  ViewOnly as PhoneViewOnly,
} from "./locked.phone";
import { lockedStates } from "./locked.states";
import { LockedValue as WebValue, ViewOnly as WebViewOnly } from "./locked.web";

const web = (props: LockedValueProps) => draw(WebValue, props);
const phone = (props: LockedValueProps) => draw(PhoneValue, props);

describe.each(Object.entries(lockedStates))("%s", (_, { props, draws }) => {
  it("is its words and a lock that says why, the same on both", () => {
    const onWeb = web(props);
    const onPhone = phone(props);
    expect(partsOnWeb(lockedLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(lockedLook, onPhone)).toEqual(draws);
    expect(words(onWeb)).toEqual([props.children]);
    expect(words(onPhone)).toEqual([props.children]);
    const alike = drawnAlike(lockedLook, onWeb, onPhone);
    expect(alike.onWeb).toEqual(alike.onPhone);
    const why = props.why ?? LOCKED_WORDS.why;
    expect(onWeb.findByType("button").props["aria-label"]).toBe(why);
    expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(why);
  });

  it.each(["rest", "night", "day"] as const)(
    "wears a plate's ink on its %s side",
    (side) => {
      const on = (value: typeof WebValue | typeof PhoneValue) =>
        draw(OnPlateProvider, {
          value: side,
          children: createElement(value, props),
        });
      const { onWeb, onPhone } = drawnAlike(
        lockedLook,
        on(WebValue),
        on(PhoneValue),
      );
      expect(onWeb).toEqual(onPhone);
      expect(onPhone).not.toEqual(
        drawnAlike(lockedLook, web(props), phone(props)).onPhone,
      );
    },
  );
});

describe("View only", () => {
  const reason = "Your rank or higher";

  it("says the words, and why, the same on both", () => {
    const name = `${LOCKED_WORDS.viewOnly}. ${reason}`;
    const onWeb = draw(WebViewOnly, { why: reason });
    const onPhone = draw(PhoneViewOnly, { why: reason });
    expect(words(onWeb)).toEqual([LOCKED_WORDS.viewOnly]);
    expect(words(onPhone)).toEqual([LOCKED_WORDS.viewOnly]);
    expect(onWeb.findByType("button").props["aria-label"]).toBe(name);
    expect(onPhone.findByType(Pressable).props.accessibilityLabel).toBe(name);
    expect(partsOnWeb(lockedLook, onWeb)).toEqual(["viewOnly", "viewWords"]);
    expect(partsOnPhone(lockedLook, onPhone)).toEqual([
      "viewOnly",
      "viewWords",
    ]);
  });

  it("says nothing on a page that locks whole, which says it once", () => {
    for (const mark of [WebViewOnly, PhoneViewOnly])
      expect(
        words(
          draw(LockedHere, {
            value: "Read only",
            children: createElement(mark, {}),
          }),
        ),
      ).toEqual([]);
  });
});

it("takes its field's label on web, which can't point at words", () => {
  const drawn = draw(FieldControlProvider, {
    value: {
      id: "a",
      labelId: "a-label",
      label: "Name",
      describedBy: undefined,
      invalid: false,
    },
    children: createElement(WebValue, null, "Northfield"),
  });
  const group = drawn.findByProps({ role: "group" });
  expect(group.props["aria-labelledby"]).toBe("a-label");
});
