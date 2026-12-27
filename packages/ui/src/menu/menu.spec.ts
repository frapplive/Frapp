import { size } from "@repo/theme/tokens";
import { expect, it, vi } from "vitest";
import {
  heightBeside,
  listAt,
  longestStep,
  type MenuEntry,
  menuPosition,
} from "./menu.model";

it("opens at the press, pulled back inside the window so no row is cut off", () => {
  const menu = { width: 236, height: 200 };
  const frame = { width: 402, height: 874 };
  const inset = { top: 60, bottom: 40, side: 14 };
  expect(menuPosition({ x: 100, y: 300 }, menu, frame, inset)).toEqual({
    left: 100,
    top: 300,
  });
  expect(menuPosition({ x: 390, y: 860 }, menu, frame, inset)).toEqual({
    left: 402 - 14 - 236,
    top: 874 - 40 - 200,
  });
  expect(menuPosition({ x: 2, y: 5 }, menu, frame, inset)).toEqual({
    left: 14,
    top: 60,
  });
});

it("stands on the point when it opens above, still inside the window", () => {
  const menu = { width: 236, height: 200 };
  const frame = { width: 402, height: 874 };
  const inset = { top: 60, bottom: 40, side: 14 };
  // The composer's plus, at the foot: the menu's bottom edge meets it.
  expect(menuPosition({ x: 20, y: 700 }, menu, frame, inset, "above")).toEqual({
    left: 20,
    top: 500,
  });
  // Too near the top to stand there: pulled down to the inset.
  expect(menuPosition({ x: 20, y: 150 }, menu, frame, inset, "above")).toEqual({
    left: 20,
    top: 60,
  });
});

it("is no taller than a held thing leaves room for, down to five rows", () => {
  const five = 5 * size.controlLarge;
  // 852 tall, a row in the middle: 384 over it, 372 under it.
  expect(heightBeside({ y: 400, height: 60 }, 450, 8, 840)).toBe(384);
  expect(heightBeside({ y: 400, height: 60 }, 300, 8, 840)).toBe(300);
  // Something that fills the page leaves no room, so it is covered.
  expect(heightBeside({ y: five - 40, height: 500 }, 450, 8, 840)).toBe(450);
});

it("opens beside the thing held, never over it", () => {
  const menu = { width: 236, height: 200 };
  const frame = { width: 402, height: 874 };
  const inset = { top: 60, bottom: 40, side: 14 };
  const row = (y: number) => ({
    x: 100,
    y: y + 20,
    thing: { x: 14, y, width: 374, height: 54 },
  });
  // Under it, with a gap.
  expect(menuPosition(row(300), menu, frame, inset)).toEqual({
    left: 100,
    top: 300 + 54 + 8,
  });
  // Near the foot there is no room under it, so over it.
  expect(menuPosition(row(700), menu, frame, inset)).toEqual({
    left: 100,
    top: 700 - 8 - 200,
  });
  // Dots low on the screen ask for over it, and get it while it fits.
  expect(menuPosition(row(400), menu, frame, inset, "above").top).toBe(
    400 - 8 - 200,
  );
  expect(menuPosition(row(120), menu, frame, inset, "above").top).toBe(
    120 + 54 + 8,
  );
});

const row = (label: string, more: object = {}): MenuEntry => ({
  label,
  icon: "edit",
  onSelect: vi.fn(),
  ...more,
});
const due = row("Due date", { submenu: [row("Today"), row("Tomorrow")] });
const said = (shown: readonly MenuEntry[]) =>
  shown.map((entry) => (entry === "separator" ? "-" : entry.label));

it("shows the list a row opened, and the rows on the way to it", () => {
  const menu = [row("Edit"), due];
  expect(said(listAt(menu, []).shown)).toEqual(["Edit", "Due date"]);
  const inside = listAt(menu, ["Due date"]);
  expect(said(inside.shown)).toEqual(["Today", "Tomorrow"]);
  expect(said(inside.open)).toEqual(["Due date"]);
});

it("falls back to the last list still there when a row on the way goes", () => {
  const { shown, open } = listAt([row("Edit")], ["Due date", "Tomorrow"]);
  expect(said(shown)).toEqual(["Edit"]);
  expect(open).toEqual([]);
});

it("puts what destroys last, under a line, whatever order it came in", () => {
  const menu = [row("Delete", { danger: true }), row("Edit")];
  expect(said(listAt(menu, []).shown)).toEqual(["Edit", "-", "Delete"]);
});

it("leaves room for the longest list a row opens, and its way back", () => {
  expect(longestStep([row("Edit"), "separator"])).toBe(0);
  expect(longestStep([row("Edit"), due])).toBe(3 * size.controlLarge);
});
