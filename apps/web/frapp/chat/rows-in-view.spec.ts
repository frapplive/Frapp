import { describe, expect, it } from "vitest";
import { rowsInView } from "./rows-in-view";

const ROW = 40;

/** 4,000 rows, one under another, with the view's top at the 2,000th's middle. */
function timeline() {
  const measured: number[] = [];
  const at = (top: number, height: number) =>
    ({ top, height, bottom: top + height }) as DOMRect;
  const scroller = document.createElement("div");
  for (let index = 0; index < 4000; index += 1) {
    const row = document.createElement("div");
    row.dataset.rowIndex = String(index);
    row.getBoundingClientRect = () => {
      measured.push(index);
      return at((index - 2000) * ROW, index === 2003 ? 0 : ROW);
    };
    scroller.append(row);
  }
  return { scroller, measured, view: at(ROW / 2, ROW * 4) };
}

describe("rowsInView (#9145)", () => {
  it("gives every row the view shows any of, and none it doesn't", () => {
    const { scroller, view } = timeline();
    // 2,003 takes no room, so it is not on screen.
    expect(rowsInView(scroller, view).map((row) => row.index)).toEqual([
      2000, 2001, 2002, 2004,
    ]);
  });

  it("measures a few rows, however many are drawn", () => {
    const { scroller, measured, view } = timeline();
    rowsInView(scroller, view);
    expect(measured.length).toBeLessThan(25);
  });

  it("gives the next one down while none is on screen", () => {
    const { scroller, view } = timeline();
    // An answer drawn between two rows fills the view.
    for (const row of [...scroller.children].slice(2000)) {
      const { top } = row.getBoundingClientRect();
      row.getBoundingClientRect = () =>
        ({ top: top + 900, height: ROW, bottom: top + 900 + ROW }) as DOMRect;
    }
    expect(rowsInView(scroller, view).map((row) => row.index)).toEqual([2000]);
  });

  it("gives none when nothing is laid out", () => {
    const scroller = document.createElement("div");
    scroller.innerHTML = '<div data-row-index="0"></div>';
    expect(rowsInView(scroller, scroller.getBoundingClientRect())).toEqual([]);
  });
});
