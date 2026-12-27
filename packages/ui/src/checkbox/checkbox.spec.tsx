import { color } from "@repo/theme/tokens";
import { Pressable } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { FOCUS_CLASS } from "../focus/focus.web";
import { choiceMarkLook } from "../choice-mark/choice-mark.look";
import { checkboxLook } from "./checkbox.look";
import { Checkbox as PhoneBox, Radio as PhoneRadio } from "./checkbox.phone";
import { checkboxStates } from "./checkbox.states";
import { Checkbox as WebBox, Radio as WebRadio } from "./checkbox.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));

const said = { onCheckedChange: vi.fn(), children: "Remind me the day before" };
const input = (root: ReactTestInstance) => root.findByType("input");
const row = (root: ReactTestInstance) => root.findByType(Pressable);

describe.each(Object.entries(checkboxStates))("%s", (_, state) => {
  it("is its mark and its words, in one look on both", () => {
    const web = draw(WebBox, { ...said, ...state, boxAt: "end" });
    const phone = draw(PhoneBox, { ...said, ...state });
    const { onWeb, onPhone } = drawnAlike(checkboxLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(partsOnWeb(checkboxLook, web)).toEqual(["frame", "words"]);
    const marks = drawnAlike(choiceMarkLook, web, phone);
    expect(marks.onWeb).toEqual(marks.onPhone);
    expect(words(web)).toEqual(words(phone));
  });

  it("is the real control, said with its answer", () => {
    const { checked, disabled = false } = state;
    const web = input(draw(WebBox, { ...said, ...state }));
    expect(web.props).toMatchObject({ type: "checkbox", checked, disabled });
    expect(row(draw(PhoneBox, { ...said, ...state })).props).toMatchObject({
      accessibilityRole: "checkbox",
      accessibilityLabel: said.children,
      accessibilityState: { checked, disabled },
      disabled,
    });
  });

  it("leaves its words to read, quieter once done with", () => {
    const style = (part: string) =>
      styleOnPhone(checkboxLook, draw(PhoneBox, { ...said, ...state }), part);
    expect(style("frame").opacity).toBeUndefined();
    expect(style("words")).toMatchObject({
      color: state.quiet ? color.textMuted : color.text,
    });
  });
});

it("draws no words where the row it leads has named it", () => {
  const phone = draw(PhoneBox, { ...said, checked: false, wordless: true });
  expect(partsOnPhone(checkboxLook, phone)).toEqual(["frame"]);
  expect(row(phone).props.accessibilityLabel).toBe(said.children);
});

it("answers the other way when pressed", () => {
  const onCheckedChange = vi.fn();
  const phone = draw(PhoneBox, { ...said, checked: true, onCheckedChange });
  row(phone).props.onPress();
  expect(onCheckedChange).toHaveBeenCalledWith(false);
});

it.each([true, false])("draws a radio as a checkbox, round (%s)", (checked) => {
  const answer = { checked, onPick: vi.fn(), children: "Active" };
  const web = draw(WebRadio, { ...answer, name: "who" });
  const phone = draw(PhoneRadio, answer);
  expect(partsOnWeb(checkboxLook, web)).toEqual(["frame", "words"]);
  expect(partsOnPhone(checkboxLook, phone)).toEqual(["frame", "words"]);
  const marks = drawnAlike(choiceMarkLook, web, phone);
  expect(marks.onWeb).toEqual(marks.onPhone);
  expect(words(web)).toEqual(words(phone));
});

it("gives way in a row, so long words wrap", () => {
  const phone = draw(PhoneBox, { ...said, checked: false });
  expect(styleOnPhone(checkboxLook, phone, "frame").flexShrink).toBe(1);
});

it("shows where the keyboard is, on the control itself", () => {
  for (const web of [
    draw(WebBox, { ...said, checked: false }),
    draw(WebRadio, {
      name: "who",
      onPick: vi.fn(),
      checked: false,
      children: "Active",
    }),
  ])
    expect(input(web).props.className).toContain(FOCUS_CLASS);
});

it("picks a radio once, and says it is one of several", () => {
  const onPick = vi.fn();
  const answer = { name: "who", onPick, children: "Active" };
  const web = draw(WebRadio, { ...answer, checked: false });
  expect(input(web).props).toMatchObject({ type: "radio", name: "who" });
  input(web).props.onChange({ target: { checked: true } });
  const phone = (checked: boolean) =>
    row(draw(PhoneRadio, { onPick, children: "Active", checked })).props;
  expect(phone(false).accessibilityRole).toBe("radio");
  phone(false).onPress();
  expect(onPick).toHaveBeenCalledTimes(2);
  phone(true).onPress();
  expect(onPick).toHaveBeenCalledTimes(2);
});
