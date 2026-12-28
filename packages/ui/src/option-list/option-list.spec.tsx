import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { draw, words } from "../../testing/parts";
import { EmptyLine } from "../empty-line/empty-line.web";
import { menuRowClass } from "../menu-row/menu-row.web";
import { Option, OptionList, OptionNote } from "./option-list.web";

type Drawn = { children?: ReactNode; className?: string };

// It reads the page around it.
vi.mock("cmdk", () => {
  const box = ({ children, className }: Drawn) => (
    <div className={className}>{children}</div>
  );
  const Item = ({
    children,
    className,
    disabled,
    onSelect,
    ...said
  }: Drawn & { disabled?: boolean; onSelect: () => void }) => (
    <button
      className={className}
      disabled={disabled}
      onClick={onSelect}
      aria-label={said["aria-label" as never]}
      aria-checked={said["aria-checked" as never]}
    >
      {children}
    </button>
  );
  const Input = ({ placeholder }: { placeholder: string }) => (
    <input placeholder={placeholder} />
  );
  return {
    Command: Object.assign(box, { Input, List: box, Group: box, Item }),
  };
});

const option = (props: object = {}) => {
  const onPick = vi.fn();
  const root = draw(Option as never, {
    value: "chairs",
    label: "Chairs",
    onPick,
    ...props,
  });
  return { row: root.findByType("button"), onPick };
};

it("picks on a press, and is a tick only where several can be on", () => {
  const { row, onPick } = option({ checked: true });
  row.props.onClick();
  expect(onPick).toHaveBeenCalledOnce();
  expect(row.props.className).toBe(menuRowClass());
  expect(row.props["aria-checked"]).toBeUndefined();
  const ticked = (checked: boolean) =>
    option({ ticks: true, checked }).row.props["aria-checked"];
  expect([ticked(true), ticked(false)]).toEqual([true, false]);
});

it("can't be picked while it is off, and looks it", () => {
  const { row } = option({ disabled: true });
  expect(row.props.disabled).toBe(true);
  expect(row.props.className).toBe(menuRowClass({ disabled: true }));
});

it("says a line in place of its options, as every empty list does", () => {
  const note = draw(OptionNote, { line: "Nothing here" });
  expect(note.findByProps({ role: "status" })).toBeDefined();
  expect(note.findAllByType(EmptyLine)).toHaveLength(1);
  expect(words(note)).toEqual(["Nothing here"]);
});

it("gives way to what is around it by its list alone", () => {
  const root = (height?: "gives") =>
    draw(OptionList, {
      height,
      search: { value: "", onChange: vi.fn(), placeholder: "Search" },
      children: null,
    }).findAllByType("div")[0]!.props.className;
  // A box of its own could shrink past the search and draw over what is under.
  expect(root("gives")).toBe("fr:contents");
  expect(root()).toContain("fr:min-h-0");
});
