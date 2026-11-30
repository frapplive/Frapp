import { describe, expect, it } from "vitest";
import { formatTimer } from "@repo/formatting";
import { startOfWeek } from "./format";

describe("formatTimer", () => {
  it("renders the drawn over-an-hour reading", () => {
    expect(formatTimer(1 * 3600 + 24 * 60 + 36)).toBe("1:24:36");
  });

  it("drops the hour segment below an hour rather than padding a meaningless zero", () => {
    expect(formatTimer(4 * 60 + 12)).toBe("4:12");
    expect(formatTimer(9)).toBe("0:09");
  });

  it("floors partial seconds instead of rounding a second the member has not earned", () => {
    expect(formatTimer(59.9)).toBe("0:59");
  });

  it("never renders a negative clock", () => {
    expect(formatTimer(-10)).toBe("0:00");
  });
});

describe("startOfWeek", () => {
  it("returns local Sunday midnight", () => {
    // A Tuesday.
    const start = startOfWeek(new Date(2026, 7, 18, 21, 30, 0));
    expect(start.getDay()).toBe(0);
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getDate()).toBe(16);
  });

  it("is already Sunday midnight when called on a Sunday evening", () => {
    // The case UTC bucketing gets wrong: 9pm Sunday local is Monday in UTC for
    // anyone east of Greenwich and still Sunday for anyone west, so a UTC week
    // boundary would disagree with the calendar the member is reading.
    const start = startOfWeek(new Date(2026, 7, 16, 21, 0, 0));
    expect(start.getDate()).toBe(16);
    expect(start.getHours()).toBe(0);
  });

  it("steps back across a month boundary", () => {
    // 2026-09-01 is a Tuesday, so its week starts in August.
    const start = startOfWeek(new Date(2026, 8, 1, 12, 0, 0));
    expect(start.getMonth()).toBe(7);
    expect(start.getDate()).toBe(30);
  });
});
