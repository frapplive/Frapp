import { describe, expect, it } from "vitest";
import {
  readRushSignupsCardPayload,
  rushSignupsCardFallback,
} from "./rush-signups-card";

const CARD = {
  day: "2026-12-21",
  starts_at: "2026-12-21T05:00:00.000Z",
  ends_at: "2026-12-22T05:00:00.000Z",
  newest_at: "2026-12-21T21:14:00.000Z",
};

describe("the day's sign-ups card (#5985)", () => {
  it("reads the server's payload, and nothing that isn't one", () => {
    expect(readRushSignupsCardPayload({ ...CARD })).toEqual(CARD);
    for (const broken of [
      null,
      "Sign-ups",
      {},
      { ...CARD, day: "today" },
      { ...CARD, day: "2026-13-40" },
      { ...CARD, starts_at: null },
      { ...CARD, ends_at: "soon" },
      { ...CARD, newest_at: undefined },
    ]) {
      expect(readRushSignupsCardPayload(broken)).toBeNull();
    }
  });

  it("drops anything else a payload carries, a name above all", () => {
    expect(
      readRushSignupsCardPayload({ ...CARD, display_name: "Alex Smith" }),
    ).toEqual(CARD);
  });

  it("writes the one line an older build shows, on the day itself", () => {
    expect(rushSignupsCardFallback("2026-12-21")).toBe(
      "Sign-ups on Monday, December 21",
    );
  });
});
