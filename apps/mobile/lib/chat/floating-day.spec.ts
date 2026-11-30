import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { floatingDayLabel, headShownIn } from "./floating-day";
import type { RowPlacement } from "./thread-layout";

const at = (day: number, hour = 12) =>
  new Date(2026, 10, day, hour, 0).toISOString();
const place = (startsDay: boolean): RowPlacement => ({
  startsRun: true,
  endsRun: true,
  startsDay,
});

describe("floatingDayLabel (#6325)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 15, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const layout = new Map<string, RowPlacement>([
    ["a", place(true)],
    ["b", place(false)],
    ["c", place(true)],
  ]);
  const view = (
    top: string | null,
    whole: string[],
    createdAt = at(27, 18),
    headShown = false,
  ) => ({
    top: top ? { key: top, createdAt } : null,
    whole: new Set(whole),
    headShown,
  });

  it("names the top row's day once its divider has scrolled away", () => {
    expect(floatingDayLabel(view("a", []), layout)).toBe("Friday, November 27");
  });

  it("names it for a row wholly on screen that doesn't start its day", () => {
    expect(floatingDayLabel(view("b", ["b"]), layout)).toBe(
      "Friday, November 27",
    );
  });

  it("names nothing while a row starting its day is wholly on screen", () => {
    expect(floatingDayLabel(view("a", ["a"]), layout)).toBeNull();
  });

  it("names nothing for a row the current list doesn't hold", () => {
    // The last channel's top row, before this list has reported.
    expect(floatingDayLabel(view("gone", []), layout)).toBeNull();
  });

  it("names a thread parent's day while the parent shows", () => {
    const head = { createdAt: at(27, 18), oldestKey: "c" };
    // The parent is Friday's; the oldest reply starts Today below it.
    expect(
      floatingDayLabel(view("c", ["c"], at(30, 9), true), layout, head),
    ).toBe("Friday, November 27");
    // Scrolled off the parent: the replies' rule.
    expect(
      floatingDayLabel(view("c", ["c"], at(30, 9), false), layout, head),
    ).toBeNull();
    // A parent from the oldest reply's own day, with its divider on screen.
    expect(
      floatingDayLabel(view("c", ["c"], at(30, 9), true), layout, {
        createdAt: at(30, 8),
        oldestKey: "c",
      }),
    ).toBeNull();
    // No replies left: the parent's day still floats over it.
    expect(
      floatingDayLabel(view(null, [], at(30, 9), true), new Map(), {
        createdAt: at(27, 18),
        oldestKey: null,
      }),
    ).toBe("Friday, November 27");
  });
});

describe("headShownIn (#6325)", () => {
  it("reads the inverted list's footer, the top of its content", () => {
    // 1000 of content, 400 on screen, a 200 parent at the far end.
    const at = (offset: number) =>
      headShownIn({ offset, viewport: 400, content: 1000, head: 200 });
    expect(at(0)).toBe(false);
    expect(at(400)).toBe(false);
    expect(at(401)).toBe(true);
    expect(at(600)).toBe(true);
  });

  it("says no until the list and the parent have been measured", () => {
    expect(
      headShownIn({ offset: 0, viewport: 400, content: 1000, head: 0 }),
    ).toBe(false);
    expect(headShownIn({ offset: 0, viewport: 0, content: 0, head: 200 })).toBe(
      false,
    );
  });
});
