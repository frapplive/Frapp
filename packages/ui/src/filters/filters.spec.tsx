import type { FilterRow } from "@repo/hooks/filter-rows";
import { act } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { PickerList } from "../picker/picker.phone";
import { Picker } from "../picker/picker.web";
import { Row } from "../row/row.phone";
import { Sheet } from "../sheet/sheet.phone";
import { FilterSheet } from "./filters.phone";
import { filtersStates } from "./filters.states";
import { FilterRowsBody } from "./filters.web";

vi.mock("../picker/picker.web", () => ({ Picker: () => null }));
vi.mock("../picker/picker.phone", () => ({ PickerList: () => null }));
vi.mock("../row/row.phone", () => ({ Row: () => null }));
vi.mock("../group/group.phone", () => ({
  Group: ({ children }: { children: unknown }) => children,
}));
vi.mock("../sheet/sheet.phone", () => ({
  Sheet: ({ children }: { children: unknown }) => children,
}));

const set = vi.fn();
beforeEach(() => void set.mockClear());

type Shown = (typeof filtersStates)[string]["filter"];
const filterOf = ({ ends, ...said }: Shown): FilterRow => ({
  ...said,
  onChange: (next) => set(said.key, next),
  ...(ends && { ends: [filterOf(ends[0]), filterOf(ends[1])] as const }),
});
const TAG = filterOf(filtersStates["one that is off"]!.filter);

const web = (...filters: FilterRow[]) => draw(FilterRowsBody, { filters });
const onClose = vi.fn();
const phone = (...rows: FilterRow[]) =>
  draw(FilterSheet, {
    filter: { rows, fact: "12 of 41" },
    open: true,
    onClose,
  });

describe.each(Object.entries(filtersStates))("%s", (_, state) => {
  const filter = filterOf(state.filter);

  it("is the same picks, reading the same, on both", () => {
    const onWeb = web(filter)
      .findAllByType(Picker)
      .map(({ props: { label, options, value, says } }) => ({
        label,
        reads: says(
          options.find((option: { value: string }) => option.value === value),
        ),
      }));
    // Beside another: the phone goes straight into a lone filter's choices.
    const other = { ...TAG, key: "other", label: "Other" };
    const onPhone = phone(filter, other)
      .findAllByType(Row)
      .slice(0, -1)
      .map(({ props: { title, value } }) => ({ label: title, reads: value }));
    expect(onWeb).toEqual(state.picks);
    expect(onPhone).toEqual(state.picks);
  });
});

describe("the phone's sheet", () => {
  it("opens a filter's choices in the rows' place, and a pick comes back", () => {
    const sheet = phone(TAG, { ...TAG, key: "other", label: "Other" });
    act(() => sheet.findAllByType(Row)[0]!.props.onOpen());
    expect(sheet.findByType(Sheet).props.title).toBe("Tag");
    act(() => sheet.findByType(PickerList).props.onPick("sports"));
    expect(set).toHaveBeenCalledWith("tag", "sports");
    expect(sheet.findAllByType(Row)).toHaveLength(2);
  });

  it("goes back to the rows from a filter's choices, with nothing picked", () => {
    const sheet = phone(TAG, { ...TAG, key: "other", label: "Other" });
    act(() => sheet.findAllByType(Row)[0]!.props.onOpen());
    act(() => sheet.findByType(Sheet).props.onStepBack());
    expect(sheet.findAllByType(Row)).toHaveLength(2);
    expect(set).not.toHaveBeenCalled();
    // How many the list now holds stands under the rows alone.
    expect(sheet.findByType(Sheet).props.fact).toBe("12 of 41");
  });

  it("is a lone filter's choices at once, and a pick closes it", () => {
    const sheet = phone(TAG);
    act(() => sheet.findByType(PickerList).props.onPick("sports"));
    expect(set).toHaveBeenCalledWith("tag", "sports");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("offers Clear only while one is on", () => {
    const other = { ...TAG, key: "other", label: "Other" };
    expect(phone(TAG, other).findByType(Sheet).props.aside).toBeUndefined();
    const { aside } = phone({ ...TAG, value: "sports" }, other).findByType(
      Sheet,
    ).props;
    act(() => aside.onPress());
    expect(set.mock.calls).toEqual([["tag", "any"]]);
  });
});
