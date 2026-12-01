import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FloatingDay,
  floatingDayLabel,
  useFloatingDay,
  type FloatingDayRow,
} from "./floating-day";

/**
 * The floating day (#6325) reads the rows' boxes, which jsdom doesn't lay
 * out, so each case sets them by hand: a scroller from 100 to 400, and rows
 * stacked in it.
 */
const box = (top: number, height: number) =>
  ({ top, bottom: top + height, height }) as DOMRect;

const at = (day: number, hour = 12) =>
  new Date(2026, 10, day, hour, 0).toISOString();

/** A scroller with one `data-index` row per box, each with or without a divider. */
function scrollerWith(
  rows: { top: number; height: number; divider?: { top: number } }[],
): HTMLElement {
  const scroller = document.createElement("div");
  scroller.getBoundingClientRect = () => box(100, 300);
  rows.forEach((row, index) => {
    const item = document.createElement("div");
    item.dataset.index = String(index);
    item.getBoundingClientRect = () => box(row.top, row.height);
    if (row.divider) {
      const divider = document.createElement("div");
      divider.dataset.slot = "day-divider";
      const dividerTop = row.divider.top;
      divider.getBoundingClientRect = () => box(dividerTop, 24);
      item.appendChild(divider);
    }
    scroller.appendChild(item);
  });
  return scroller;
}

describe("floatingDayLabel (#6325)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 15, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const rows: FloatingDayRow[] = [
    { startsDay: true, message: { created_at: at(27, 18) } },
    { startsDay: false, message: { created_at: at(27, 19) } },
    { startsDay: true, message: { created_at: at(30, 9) } },
  ];

  it("names the day of the top row once its divider has scrolled away", () => {
    // Row 0 is above the screen; row 1 is cut by the top edge.
    const scroller = scrollerWith([
      { top: 0, height: 80, divider: { top: 0 } },
      { top: 80, height: 80 },
      { top: 160, height: 80, divider: { top: 160 } },
    ]);
    expect(floatingDayLabel(scroller, rows)).toBe("Friday, November 27");
  });

  it("floats nothing while the top row's own divider is wholly on screen", () => {
    const scroller = scrollerWith([
      { top: 100, height: 80, divider: { top: 100 } },
      { top: 180, height: 80 },
      { top: 260, height: 80, divider: { top: 260 } },
    ]);
    expect(floatingDayLabel(scroller, rows)).toBeNull();
  });

  it("floats the day while the top row's divider is cut off above", () => {
    const scroller = scrollerWith([
      { top: 90, height: 80, divider: { top: 90 } },
      { top: 170, height: 80 },
      { top: 250, height: 80, divider: { top: 250 } },
    ]);
    expect(floatingDayLabel(scroller, rows)).toBe("Friday, November 27");
  });

  it("uses the divider's own words, Today included", () => {
    const scroller = scrollerWith([
      { top: -100, height: 80, divider: { top: -100 } },
      { top: -20, height: 80 },
      { top: 60, height: 300, divider: { top: 60 } },
    ]);
    expect(floatingDayLabel(scroller, rows)).toBe("Today");
  });

  it("names a thread parent's day while the parent is on screen", () => {
    const scroller = scrollerWith([
      { top: 300, height: 80, divider: { top: 300 } },
    ]);
    const head = document.createElement("div");
    head.dataset.slot = "timeline-head";
    head.getBoundingClientRect = () => box(100, 200);
    scroller.prepend(head);
    const replies: FloatingDayRow[] = [
      { startsDay: true, message: { created_at: at(30, 9) } },
    ];
    // Friday's parent over Today's first reply: the parent's day floats.
    expect(floatingDayLabel(scroller, replies, at(27, 18))).toBe(
      "Friday, November 27",
    );
    // A parent from the reply's own day, whose divider is on screen: once.
    expect(floatingDayLabel(scroller, replies, at(30, 8))).toBeNull();
    // Scrolled past the parent: the replies' rule again.
    head.getBoundingClientRect = () => box(-200, 200);
    expect(floatingDayLabel(scroller, replies, at(27, 18))).toBeNull();
  });

  it("floats nothing before the rows are laid out", () => {
    const scroller = scrollerWith([
      { top: 0, height: 0 },
      { top: 0, height: 0 },
    ]);
    expect(floatingDayLabel(scroller, rows)).toBeNull();
  });
});

function Probe({ rows }: { rows: FloatingDayRow[] }) {
  const { label, scrollerRef } = useFloatingDay(rows);
  return (
    <div>
      <div data-testid="scroller" ref={scrollerRef} />
      {label ? <FloatingDay label={label} /> : null}
    </div>
  );
}

describe("useFloatingDay (#6325)", () => {
  it("re-measures on scroll, once a frame", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const rows: FloatingDayRow[] = [
      { startsDay: true, message: { created_at: "2025-03-03T12:00:00Z" } },
    ];
    const { getByTestId, container } = render(<Probe rows={rows} />);
    const scroller = getByTestId("scroller");
    scroller.getBoundingClientRect = () => box(100, 300);
    const item = document.createElement("div");
    item.dataset.index = "0";
    item.getBoundingClientRect = () => box(100, 80);
    const divider = document.createElement("div");
    divider.dataset.slot = "day-divider";
    divider.getBoundingClientRect = () => box(100, 24);
    item.appendChild(divider);
    scroller.appendChild(item);

    // The mount's measure: the divider is on screen, so nothing floats.
    act(() => frames.splice(0).forEach((cb) => cb(0)));
    expect(container.querySelector('[data-slot="floating-day"]')).toBeNull();

    // Scrolled: the divider has gone above the top.
    item.getBoundingClientRect = () => box(40, 80);
    divider.getBoundingClientRect = () => box(40, 24);
    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
      scroller.dispatchEvent(new Event("scroll"));
    });
    expect(frames).toHaveLength(1);
    act(() => frames.splice(0).forEach((cb) => cb(0)));
    const chip = container.querySelector('[data-slot="floating-day"]');
    expect(chip?.textContent).toMatch(/March 3, 2025/);
    expect(chip?.getAttribute("aria-hidden")).toBe("true");
    vi.restoreAllMocks();
  });

  it("re-measures when the rows change, as a page of history landing does", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const first: FloatingDayRow[] = [
      { startsDay: true, message: { created_at: "2025-03-03T12:00:00Z" } },
    ];
    const { getByTestId, container, rerender } = render(<Probe rows={first} />);
    const scroller = getByTestId("scroller");
    scroller.getBoundingClientRect = () => box(100, 300);
    const item = document.createElement("div");
    item.dataset.index = "0";
    item.getBoundingClientRect = () => box(40, 80);
    scroller.appendChild(item);
    act(() => frames.splice(0).forEach((cb) => cb(0)));
    expect(
      container.querySelector('[data-slot="floating-day"]')?.textContent,
    ).toMatch(/March 3, 2025/);

    // An older page landed: index 0 is now another day's row.
    rerender(
      <Probe
        rows={[
          { startsDay: true, message: { created_at: "2025-02-10T12:00:00Z" } },
          ...first,
        ]}
      />,
    );
    act(() => frames.splice(0).forEach((cb) => cb(0)));
    expect(
      container.querySelector('[data-slot="floating-day"]')?.textContent,
    ).toMatch(/February 10, 2025/);
    vi.restoreAllMocks();
  });
});
