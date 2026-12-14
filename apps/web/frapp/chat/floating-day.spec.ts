import { describe, expect, it } from "vitest";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import { floatingDayLabel, type FloatingDayRow } from "./floating-day";

/**
 * The floating day over the new web timeline (#7870), today's rule (#6325):
 * the top row's day, unless that row's own day line is on screen.
 */
const MONDAY = "2026-12-07T15:00:00Z";
const TUESDAY = "2026-12-08T15:00:00Z";

function box(top: number, height: number): DOMRect {
  return {
    top,
    bottom: top + height,
    height,
    left: 0,
    right: 100,
    width: 100,
    x: 0,
    y: top,
    toJSON: () => ({}),
  };
}

/** A scroller whose top edge is at 100, with rows and day lines placed. */
function scroller(
  parts: { kind: "row" | "line"; index: number; top: number }[],
): HTMLElement {
  const root = document.createElement("div");
  root.getBoundingClientRect = () => box(100, 400);
  for (const part of parts) {
    const node = document.createElement("div");
    if (part.kind === "row") node.dataset.rowIndex = String(part.index);
    else node.dataset.dayLine = String(part.index);
    node.getBoundingClientRect = () => box(part.top, 40);
    root.append(node);
  }
  return root;
}

const rows: FloatingDayRow[] = [
  { startsDay: true, row: { message: { created_at: MONDAY } } },
  { startsDay: false, row: { message: { created_at: MONDAY } } },
  { startsDay: true, row: { message: { created_at: TUESDAY } } },
];

describe("floatingDayLabel (#7870)", () => {
  it("names the top row's day once its day line has scrolled away", () => {
    const view = scroller([
      { kind: "line", index: 0, top: 20 },
      { kind: "row", index: 0, top: 60 },
      { kind: "row", index: 1, top: 110 },
    ]);
    expect(floatingDayLabel(view, rows)).toBe(dayDividerLabel(MONDAY));
  });

  it("names nothing while the top row's own day line is on screen", () => {
    const view = scroller([
      { kind: "line", index: 2, top: 120 },
      { kind: "row", index: 2, top: 160 },
    ]);
    expect(floatingDayLabel(view, rows)).toBeNull();
  });

  it("names nothing with no row drawn", () => {
    expect(floatingDayLabel(scroller([]), rows)).toBeNull();
  });
});
