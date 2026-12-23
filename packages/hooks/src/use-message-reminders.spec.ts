import { describe, expect, it } from "vitest";
import {
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  customReminderWord,
  messageReminderPresetTime,
  reminderEntryToDate,
  reminderSetDescription,
} from "./use-message-reminders";

describe("messageReminderPresetTime (#4957)", () => {
  // A Wednesday, mid-afternoon local time.
  const now = new Date(2026, 10, 11, 15, 7);

  it("counts the short presets from now", () => {
    expect(messageReminderPresetTime("20m", now).getTime()).toBe(
      now.getTime() + 20 * 60_000,
    );
    expect(messageReminderPresetTime("1h", now).getTime()).toBe(
      now.getTime() + 60 * 60_000,
    );
    expect(messageReminderPresetTime("3h", now).getTime()).toBe(
      now.getTime() + 180 * 60_000,
    );
  });

  it("lands Tomorrow at 9:00 AM local", () => {
    expect(messageReminderPresetTime("tomorrow", now)).toEqual(
      new Date(2026, 10, 12, 9),
    );
  });

  it("lands Next week on next Monday at 9:00 AM, a full week on from a Monday", () => {
    expect(messageReminderPresetTime("next-week", now)).toEqual(
      new Date(2026, 10, 16, 9),
    );
    expect(
      messageReminderPresetTime("next-week", new Date(2026, 10, 16, 8)),
    ).toEqual(new Date(2026, 10, 23, 9));
    expect(
      messageReminderPresetTime("next-week", new Date(2026, 10, 15, 22)),
    ).toEqual(new Date(2026, 10, 16, 9));
  });
});

describe("reminderSetDescription (#4957)", () => {
  const now = new Date(2026, 10, 14, 15, 0); // Saturday

  it("says today and tomorrow in lower case, mid-sentence", () => {
    expect(reminderSetDescription(new Date(2026, 10, 15, 9, 0), now)).toMatch(
      /^I'll remind you tomorrow at 9:00\sAM\.$/,
    );
    expect(reminderSetDescription(new Date(2026, 10, 14, 16, 20), now)).toMatch(
      /^I'll remind you today at 4:20\sPM\.$/,
    );
  });

  it("keeps a weekday's capital", () => {
    expect(reminderSetDescription(new Date(2026, 10, 16, 9, 0), now)).toMatch(
      /^I'll remind you Monday at 9:00\sAM\.$/,
    );
  });
});

describe("reminderEntryToDate", () => {
  it("reads a picked day and time in the member's own time zone", () => {
    expect(reminderEntryToDate("2026-11-20T17:30")).toEqual(
      new Date(2026, 10, 20, 17, 30),
    );
  });

  it("reads nothing while the day or the time is missing", () => {
    expect(reminderEntryToDate("2026-11-20T")).toBeNull();
    expect(reminderEntryToDate("T17:30")).toBeNull();
  });
});

describe("customReminderWord", () => {
  const now = new Date(2026, 10, 11, 15, 7);
  const ahead = (ms: number) => new Date(now.getTime() + ms);
  const YEAR_MS = MESSAGE_REMINDER_MAX_AHEAD_DAYS * 24 * 60 * 60_000;

  it("says why Set is held, and takes the next moment through a year ahead", () => {
    expect(customReminderWord(new Date(Number.NaN), now)).toBe(
      "Day and time needed",
    );
    expect(customReminderWord(now, now)).toBe("Time already passed");
    expect(customReminderWord(ahead(1), now)).toBeNull();
    expect(customReminderWord(ahead(YEAR_MS), now)).toBeNull();
    expect(customReminderWord(ahead(YEAR_MS + 1), now)).toBe(
      "Over a year away",
    );
  });
});
