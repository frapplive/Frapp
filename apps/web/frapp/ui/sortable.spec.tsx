import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Sortable, type SortableRow } from "@repo/ui/web/sortable";

afterEach(cleanup);

/** The parts that need a page: the grip's keys and where the focus goes. */
const ROWS: SortableRow[] = ["Formal moves", "A second washer"].map(
  (title) => ({ key: title, label: title, title }),
);

function Agenda({
  rows = ROWS,
  waiting = false,
}: {
  rows?: SortableRow[];
  waiting?: boolean;
}) {
  const [shown, setShown] = useState(rows);
  return (
    <Sortable
      label="Agenda items"
      rows={shown}
      movable
      waiting={waiting}
      onMove={(from, to) =>
        setShown((were) => {
          const next = [...were];
          next.splice(to, 0, ...next.splice(from, 1));
          return next;
        })
      }
    />
  );
}

const titles = () =>
  screen.getAllByRole("listitem").map((row) => row.textContent);
const grip = (label: string) =>
  screen.getByRole("button", { name: new RegExp(label) });

it("moves a row by its grip's arrows, says where it is, and keeps the focus", () => {
  render(<Agenda />);
  grip("Formal moves").focus();
  fireEvent.keyDown(grip("Formal moves"), { key: "ArrowDown" });
  expect(titles()).toEqual(["A second washer", "Formal moves"]);
  expect(screen.getByText("Formal moves, 2 of 2")).toBeInTheDocument();
  expect(grip("Formal moves")).toHaveFocus();
  // Nowhere further down.
  fireEvent.keyDown(grip("Formal moves"), { key: "ArrowDown" });
  expect(titles()).toEqual(["A second washer", "Formal moves"]);
});

it("holds still while a write is out", () => {
  render(<Agenda waiting />);
  fireEvent.keyDown(grip("Formal moves"), { key: "ArrowDown" });
  expect(titles()).toEqual(["Formal moves", "A second washer"]);
});

it("nests a row with Ctrl and ], and says so", () => {
  const onIndent = vi.fn(() => "A second washer, under Formal moves");
  render(<Agenda rows={[ROWS[0]!, { ...ROWS[1]!, onIndent }]} />);
  fireEvent.keyDown(grip("A second washer"), { key: "]", ctrlKey: true });
  expect(onIndent).toHaveBeenCalledTimes(1);
  expect(
    screen.getByText("A second washer, under Formal moves"),
  ).toBeInTheDocument();
  // On the first row it does nothing.
  fireEvent.keyDown(grip("Formal moves"), { key: "]", ctrlKey: true });
  expect(titles()).toEqual(["Formal moves", "A second washer"]);
});
