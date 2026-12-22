import { describe, expect, it } from "vitest";
import {
  welcomeDueMark,
  readWelcomeDueMark,
  WELCOME_CARD_DAYS,
} from "./welcome-card";

// Thursday, November 19, 2026, 3:00 PM local.
const NOW = new Date(2026, 10, 19, 15, 0);

describe("welcome-due mark", () => {
  it("reads back who and which chapter while it is due", () => {
    const mark = welcomeDueMark("u-1", "ch-1", NOW);
    expect(readWelcomeDueMark(mark, NOW)).toEqual({
      userId: "u-1",
      chapterKey: "ch-1",
    });
  });

  it("lapses after a week, so What's new isn't held for good", () => {
    const mark = welcomeDueMark("u-1", "ch-1", NOW);
    const later = (days: number) =>
      new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
    expect(
      readWelcomeDueMark(mark, later(WELCOME_CARD_DAYS - 0.5)),
    ).not.toBeNull();
    expect(readWelcomeDueMark(mark, later(WELCOME_CARD_DAYS + 0.5))).toBeNull();
  });

  it("is not due for nothing stored or a mark it can't read", () => {
    expect(readWelcomeDueMark(null, NOW)).toBeNull();
    expect(readWelcomeDueMark("u-1:ch-1", NOW)).toBeNull();
    expect(readWelcomeDueMark("u-1:ch-1:soon", NOW)).toBeNull();
  });
});
