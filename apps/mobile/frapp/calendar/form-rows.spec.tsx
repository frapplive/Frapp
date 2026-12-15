import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { fieldRowStacks } from "./form-rows";
import { whenRowWords } from "./when-row";

// A Sunday afternoon on this device's clock, so it reads the same in any zone.
const sunday = new Date(2026, 11, 13, 15, 0);

describe("a form row's name never gives way (#7976)", () => {
  it("keeps a short value beside its name", () => {
    expect(fieldRowStacks({ row: 320, name: 36, value: 140 })).toBe(false);
  });

  it("moves a value too long to sit beside its name under it, never cutting the name", () => {
    // Paul's "D": Due beside "Friday, December 18" and a time on a phone.
    expect(fieldRowStacks({ row: 300, name: 36, value: 250 })).toBe(true);
  });

  it("stacks nothing before the row is measured", () => {
    expect(fieldRowStacks({ row: 0, name: 36, value: 250 })).toBe(false);
  });
});

describe("a day and a time on a row, written out", () => {
  it("says Today, Tomorrow and the weekday within the week, then the date", () => {
    expect(whenRowWords("2026-12-13", "21:00", sunday)).toBe("Today, 9:00 PM");
    expect(whenRowWords("2026-12-14", null, sunday)).toBe("Tomorrow");
    expect(whenRowWords("2026-12-18", "18:30", sunday)).toBe("Friday, 6:30 PM");
    expect(whenRowWords("2026-12-25", null, sunday)).toBe("December 25");
  });

  it("says a time alone, and nothing while neither is picked", () => {
    expect(whenRowWords(null, "19:00", sunday)).toBe("7:00 PM");
    expect(whenRowWords(null, null, sunday)).toBeNull();
  });
});
