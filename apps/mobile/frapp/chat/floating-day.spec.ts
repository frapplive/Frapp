import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { floatingDayLabel, type FloatingDayRow } from "./floating-day";

const row = (key: string, day: number, startsDay: boolean): FloatingDayRow => ({
  startsDay,
  row: {
    message: {
      client_message_id: key,
      created_at: new Date(2026, 10, day, 12, 0).toISOString(),
    },
  },
});

describe("floatingDayLabel (#6325)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 15, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const rows = [row("a", 27, true), row("b", 27, false), row("c", 30, true)];
  const label = (top: string | null, whole: string[]) =>
    floatingDayLabel({ top, whole: new Set(whole) }, rows);

  it("names the top row's day once its day line has scrolled away", () => {
    expect(label("a", [])).toBe("Friday, November 27");
  });

  it("names it for a row wholly on screen that doesn't start its day", () => {
    expect(label("b", ["b"])).toBe("Friday, November 27");
  });

  it("names nothing while a row starting its day is wholly on screen", () => {
    expect(label("a", ["a"])).toBeNull();
  });

  it("names nothing for a row the current list doesn't hold", () => {
    // The last channel's top row, before this list has reported.
    expect(label("gone", [])).toBeNull();
  });
});
