import { describe, expect, it } from "vitest";
import { rushDayInSentence, rushInstantInSentence } from "./rush-dates";

// A Tuesday.
const TODAY = "2026-11-24";

describe("a day inside a sentence", () => {
  it("lowers today, yesterday and tomorrow, and keeps a weekday's capital", () => {
    expect(rushDayInSentence(TODAY, TODAY)).toBe("today");
    expect(rushDayInSentence("2026-11-23", TODAY)).toBe("yesterday");
    expect(rushDayInSentence("2026-11-25", TODAY)).toBe("tomorrow");
    expect(rushDayInSentence("2026-11-27", TODAY)).toBe("Friday");
    expect(rushDayInSentence("2026-11-10", TODAY)).toBe("November 10");
  });

  it("reads a time as its day on this device", () => {
    // Local clock parts, so the day holds in any time zone.
    const late = new Date(2026, 10, 23, 23, 30).toISOString();
    expect(rushInstantInSentence(late, TODAY)).toBe("yesterday");
  });

  it("says a time by its weekday for the past week, then by its date", () => {
    const at = (day: number) => new Date(2026, 10, day, 12).toISOString();
    expect(rushInstantInSentence(at(22), TODAY)).toBe("Sunday");
    expect(rushInstantInSentence(at(18), TODAY)).toBe("Wednesday");
    expect(rushInstantInSentence(at(17), TODAY)).toBe("November 17");
  });
});
