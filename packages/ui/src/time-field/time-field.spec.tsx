import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { pickerPillLook } from "../picker-pill/picker-pill.look";
import { TimeField as PhoneField } from "./time-field.phone";
import {
  formatTimeLabel,
  QUARTER_HOURS,
  timeOptions,
} from "./time-field.model";
import { timeFieldStates } from "./time-field.states";
import { TimeField as WebField } from "./time-field.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));
vi.mock("../popover/popover.phone", () => ({ Popover: () => null }));
vi.mock("../popover/popover.web", () => ({
  Popover: ({ trigger }: { trigger: ReactNode }) => trigger,
}));

it.each(Object.entries(timeFieldStates))(
  "%s: one pill and one set of words on both",
  (_, { props, words: shown, says }) => {
    const said = { ...props, onChange: vi.fn(), size: "small" } as const;
    const web = draw(WebField, said);
    const phone = draw(PhoneField, said);
    expect(words(web)).toEqual([shown]);
    expect(words(phone)).toEqual([shown]);
    const pill = web.findByType("button").props;
    expect(pill["aria-label"]).toBe(says);
    expect(phone.findByType(Pressable).props.accessibilityLabel).toBe(says);
    expect(pill.disabled).toBe(props.disabled ?? false);
    const { onWeb, onPhone } = drawnAlike(pickerPillLook, web, phone);
    expect(onWeb).toEqual(onPhone);
  },
);

describe("a time's words", () => {
  it.each([
    ["18:30", "6:30 PM"],
    ["21:00", "9:00 PM"],
    ["00:00", "12:00 AM"],
    ["12:05", "12:05 PM"],
    ["06:48", "6:48 AM"],
  ])("%s reads %s", (time, label) => {
    expect(formatTimeLabel(time)).toBe(label);
  });

  it.each(["", null, "6:30", "24:00", "18:60", "noon"])(
    "%s is not a time",
    (time) => {
      expect(formatTimeLabel(time)).toBe("");
    },
  );
});

describe("the times offered for what was typed", () => {
  it("offers every quarter hour when nothing is typed", () => {
    expect(timeOptions("")).toEqual(QUARTER_HOURS);
    expect(QUARTER_HOURS).toHaveLength(96);
    expect(QUARTER_HOURS[0]).toBe("00:00");
    expect(QUARTER_HOURS[95]).toBe("23:45");
  });

  it.each([
    // typed, anchor, the first time offered
    ["648", "19:00", "18:48"],
    ["6:48 pm", "09:00", "18:48"],
    ["6:48pm", "09:00", "18:48"],
    ["18:48", "09:00", "18:48"],
    ["648", "09:00", "06:48"],
    ["7", "19:00", "19:00"],
    ["10", "09:00", "10:00"],
    ["noon", "19:00", "12:00"],
    ["0730", "19:00", "07:30"],
  ])("%s near %s leads with %s", (typed, anchor, first) => {
    expect(timeOptions(typed, anchor)[0]).toBe(first);
  });

  it("puts a typed time first once, then the quarter hours that start the same way", () => {
    expect(timeOptions("6:3", "19:00")).toEqual(["06:30", "18:30"]);
    expect(timeOptions("630", "19:00")).toEqual(["18:30", "06:30"]);
    expect(timeOptions("6", "19:00")).toEqual([
      "18:00",
      "06:00",
      "06:15",
      "06:30",
      "06:45",
      "18:15",
      "18:30",
      "18:45",
    ]);
  });

  it("offers nothing for what is not a time", () => {
    expect(timeOptions("banquet")).toEqual([]);
    expect(timeOptions("25:00")).toEqual([]);
  });
});
