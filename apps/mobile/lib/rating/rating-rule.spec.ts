import { describe, expect, it } from "vitest";
import { type RatingRecord, ratingHold } from "./rating-rule";

const at = (iso: string) => new Date(iso).getTime();
const NOW = at("2027-01-20T18:00:00");

const READY: RatingRecord = {
  userId: "me",
  days: ["1", "2", "3", "4", "5"],
  messages: 5,
  failedAt: null,
  crashedAt: null,
  askedAt: null,
};

const hold = (
  record: Partial<RatingRecord> = {},
  facts: Partial<Parameters<typeof ratingHold>[0]> = {},
) =>
  ratingHold({
    now: NOW,
    record: { ...READY, ...record },
    joinedAt: at("2027-01-13T17:59:00"),
    team: false,
    listed: true,
    fromNotification: false,
    ...facts,
  });

describe("ratingHold (#9409)", () => {
  it("lets the prompt through for someone settled in, on a good day", () => {
    expect(hold()).toBeNull();
  });

  it("waits seven days from joining, and for an account whose date isn't known", () => {
    expect(hold({}, { joinedAt: at("2027-01-13T18:01:00") })).toBe(
      "new-account",
    );
    expect(hold({}, { joinedAt: null })).toBe("new-account");
  });

  it("waits for five days of use and five messages", () => {
    expect(hold({ days: ["1", "2", "3", "4"] })).toBe("few-days");
    expect(hold({ messages: 4 })).toBe("few-messages");
  });

  it("sits out the rest of a day something failed on", () => {
    expect(hold({ failedAt: at("2027-01-20T00:01:00") })).toBe("failed-today");
    expect(hold({ failedAt: at("2027-01-19T23:59:00") })).toBeNull();
  });

  it("sits out the seven days after a crash", () => {
    expect(hold({ crashedAt: at("2027-01-13T18:01:00") })).toBe("crash");
    expect(hold({ crashedAt: at("2027-01-13T17:59:00") })).toBeNull();
  });

  it("sits out an open that came from a notification", () => {
    expect(hold({}, { fromNotification: true })).toBe("notification");
  });

  it("asks again after six months, not before", () => {
    expect(hold({ askedAt: at("2026-07-20T18:01:00") })).toBe("asked-lately");
    expect(hold({ askedAt: at("2026-07-20T17:59:00") })).toBeNull();
  });

  it("never asks the team, or where the store takes no reviews yet", () => {
    expect(hold({}, { team: true })).toBe("team");
    expect(hold({}, { listed: false })).toBe("no-store");
  });
});
