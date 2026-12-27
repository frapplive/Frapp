import { size } from "@repo/theme/phone";
import { TextInput } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { numberFieldLook } from "./number-field.look";
import { kept } from "./number-field.model";
import { NumberField as PhoneField } from "./number-field.phone";
import { numberFieldStates } from "./number-field.states";
import { NumberField as WebField } from "./number-field.web";

const onChange = vi.fn();

describe.each(Object.entries(numberFieldStates))("%s", (_, state) => {
  it("is its box and its unit, in one look on both", () => {
    const web = draw(WebField, { ...state, onChange });
    const phone = draw(PhoneField, { ...state, onChange });
    const { onWeb, onPhone } = drawnAlike(numberFieldLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(partsOnWeb(numberFieldLook, web)).toEqual([
      "frame",
      "box",
      ...(state.unit ? ["unit"] : []),
    ]);
    expect(words(web)).toEqual(words(phone));
  });

  it("is named with its unit, which is hidden beside it", () => {
    const name = state.unit ? `${state.label} (${state.unit})` : state.label;
    const web = draw(WebField, { ...state, onChange }).findByType("input");
    const phone = draw(PhoneField, { ...state, onChange });
    expect(web.props["aria-label"]).toBe(name);
    expect(phone.findByType(TextInput).props.accessibilityLabel).toBe(name);
  });
});

it("is edged in the chapter's color while it is typed in", () => {
  const web = draw(WebField, { value: "3", onChange });
  const phone = draw(PhoneField, { value: "3", onChange });
  act(() => phone.findByType(TextInput).props.onFocus({}));
  const drawn = drawnAlike(numberFieldLook, web, phone, "focus");
  expect(drawn.onWeb).toEqual(drawn.onPhone);
});

it("answers a finger past its edges", () => {
  const phone = draw(PhoneField, { value: "3", onChange });
  const { height } = styleOnPhone(numberFieldLook, phone, "box");
  const { top, bottom } = phone.findByType(TextInput).props.hitSlop;
  expect(Number(height) + top + bottom).toBeGreaterThanOrEqual(size.touch);
});

describe("what it keeps", () => {
  it.each([
    ["12", { max: 99 }, "12"],
    ["", { max: 99 }, ""],
    ["1a", {}, null],
    ["100", { max: 99 }, null],
    ["100", {}, "100"],
  ])("of %j with %j is %j", (typed, takes, held) => {
    expect(kept(typed, takes)).toBe(held);
  });

  it("is the caller's to say for a number that isn't whole", () => {
    const typed = (text: string) => text.replace(/[^\d.]/g, "");
    expect(kept("1.25h", { typed, max: 5 })).toBe("1.25");
  });
});
