import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { pickerPillLook } from "../picker-pill/picker-pill.look";
import { DateField as PhoneField } from "./date-field.phone";
import { dateFieldStates } from "./date-field.states";
import { DateField as WebField } from "./date-field.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));
vi.mock("../popover/popover.phone", () => ({ Popover: () => null }));
vi.mock("../popover/popover.web", () => ({
  Popover: ({ trigger }: { trigger: ReactNode }) => trigger,
}));

const NOW = new Date(2026, 11, 2, 9, 0);

it.each(Object.entries(dateFieldStates))(
  "%s: one pill and one set of words on both",
  (_, { props, words: shown, says }) => {
    const said = {
      ...props,
      now: NOW,
      onChange: vi.fn(),
      size: "small",
    } as const;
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
