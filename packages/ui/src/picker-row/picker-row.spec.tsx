import type { ReactNode } from "react";
import { act } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { PickOne } from "../picker/picker.phone";
import { Row, RowArrow } from "../row/row.phone";
import { PickerRow } from "./picker-row.phone";

const opens = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn() }));
vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));
vi.mock("../sheet/sheet.phone", () => ({ SheetSearch: () => null }));
vi.mock("../picker-opens/picker-opens.phone", () => ({
  usePickerList: ({
    list,
    ...how
  }: {
    list: (beside: boolean, close: () => void) => ReactNode;
  }) => ({ open: opens.open, node: <i {...how}>{list(true, opens.close)}</i> }),
}));

const onChange = vi.fn();
beforeEach(() => void vi.clearAllMocks());

const OPTIONS = [
  { value: "all", label: "Everything" },
  { value: "none", label: "Nothing" },
];
const row = (props: object = {}) =>
  draw(PickerRow as never, {
    title: "Notify me about",
    value: "all",
    options: OPTIONS,
    onChange,
    ...props,
  });

/** A row that is one setting: only the phone has it, so there is no twin. */
it("opens its choices on a press, and commits a pick that changed it", () => {
  const root = row();
  root.findByType(Row).props.onOpen();
  expect(opens.open).toHaveBeenCalledOnce();
  const list = root
    .findByType(PickOne)
    .findAll(({ props }) => typeof props.onPick === "function")[0]!;
  act(() => list.props.onPick("all"));
  expect(opens.close).toHaveBeenCalledOnce();
  expect(onChange).not.toHaveBeenCalled();
  act(() => list.props.onPick("none"));
  expect(onChange).toHaveBeenCalledWith("none");
});

it("opens nothing while its last pick is being saved", () => {
  expect(row({ disabled: true }).findByType(Row).props.onOpen).toBe(undefined);
});

it("says its pick at its end, or shows that it opens", () => {
  const said = row({ shown: "Everything" });
  expect(said.findByType(Row).props).toMatchObject({
    value: "Everything",
    picks: true,
    trailing: undefined,
  });
  expect(row().findByType(Row).props.trailing.type).toBe(RowArrow);
});

it("is named by its title, or by what is picked", () => {
  const label = (props?: object) =>
    row(props).findByType("i").props.label as string;
  expect(label()).toBe("Notify me about");
  expect(label({ label: "Notifications" })).toBe("Notifications");
});
