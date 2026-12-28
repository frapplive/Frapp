import type { FilterRow } from "@repo/hooks/filter-rows";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, words } from "../../testing/parts";
import { ActiveFilterChips as PhoneChips } from "./active-filter-chips.phone";
import { activeFilterChipsStates } from "./active-filter-chips.states";
import { ActiveFilterChips as WebChips } from "./active-filter-chips.web";

const set = vi.fn();
beforeEach(() => void set.mockClear());
// Where the focus is, which a cross that goes hands on.
vi.stubGlobal("document", { activeElement: null });

const rowsOf = (state: string): FilterRow[] =>
  activeFilterChipsStates[state]!.filters.map((filter) => ({
    ...filter,
    onChange: (next) => set(filter.key, next),
  }));

const both = (filters: readonly FilterRow[]) => ({
  web: draw(WebChips, { filters }),
  phone: draw(PhoneChips, { filters }),
});
/** Every press on each, by what is heard of it. */
const presses = ({ web, phone }: ReturnType<typeof both>) => ({
  web: web.findAllByType("button").map((button) => ({
    says: button.props["aria-label"] ?? words(button).join(" "),
    press: () => button.props.onClick({ currentTarget: { focus: vi.fn() } }),
  })),
  phone: phone.findAllByType(Pressable).map(({ props }) => ({
    says: props.accessibilityLabel,
    press: () => props.onPress(),
  })),
});

it.each(Object.entries(activeFilterChipsStates))(
  "%s: the same words and presses on both",
  (state, { words: said, presses: heard }) => {
    const drawn = both(rowsOf(state));
    for (const side of ["web", "phone"] as const) {
      expect(words(drawn[side])).toEqual(said);
      expect(presses(drawn)[side].map(({ says }) => says)).toEqual(heard);
    }
  },
);

it("with two, each cross puts one back, and Clear all puts back both", () => {
  const drawn = both(rowsOf("two on, and the way to clear both"));
  for (const side of ["web", "phone"] as const) {
    set.mockClear();
    const [, owner, all] = presses(drawn)[side];
    act(() => owner!.press());
    expect(set.mock.calls).toEqual([["owner", "any"]]);
    act(() => all!.press());
    expect(set.mock.calls.slice(1)).toEqual([
      ["tag", "any"],
      ["owner", "any"],
    ]);
  }
});
