import { describe, expect, it } from "vitest";
import {
  formatScheduledFor,
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduledLine,
  scheduledSoonestFirst,
  scheduleDayRange,
  scheduleParts,
  scheduleTimeProblem,
  schedulePresets,
  sendLaterPresets,
  sendLaterRefusal,
} from "./scheduled-message-times";

// Local-time constructors, so the cases read the same in any zone.
const at = (y: number, mo: number, d: number, h = 0, mi = 0) =>
  new Date(y, mo - 1, d, h, mi);

describe("scheduleDayRange", () => {
  it("offers today through the furthest the API takes, for a new message and an edit", () => {
    expect(scheduleDayRange(new Date(2026, 11, 14, 18))).toEqual({
      first: "2026-12-14",
      last: "2027-04-13",
    });
  });
});

describe("schedulePresets", () => {
  it("offers tomorrow at 9 and next Monday at 9 on a weekday", () => {
    // Wednesday, Nov 11 2026.
    const presets = schedulePresets(at(2026, 11, 11, 22, 15));
    expect(presets.map((p) => p.key)).toEqual(["tomorrow", "monday"]);
    expect(presets[0].at).toEqual(at(2026, 11, 12, 9));
    expect(presets[1]?.at).toEqual(at(2026, 11, 16, 9));
  });

  it("offers only tomorrow on a Sunday, when tomorrow is Monday", () => {
    const presets = schedulePresets(at(2026, 11, 15, 21));
    expect(presets.map((p) => p.key)).toEqual(["tomorrow"]);
    expect(presets[0].at).toEqual(at(2026, 11, 16, 9));
  });

  it("offers the Monday a week out on a Monday", () => {
    const presets = schedulePresets(at(2026, 11, 16, 8));
    expect(presets[1]?.at).toEqual(at(2026, 11, 23, 9));
  });
});

describe("formatScheduledFor", () => {
  const now = at(2026, 11, 11, 22);
  it("says today and tomorrow by name", () => {
    expect(formatScheduledFor(at(2026, 11, 11, 23), now)).toMatch(/^Today at /);
    expect(formatScheduledFor(at(2026, 11, 12, 9), now)).toMatch(
      /^Tomorrow at /,
    );
  });
  it("names the year only when it isn't this one", () => {
    expect(formatScheduledFor(at(2026, 11, 20, 9), now)).not.toMatch(/2026/);
    expect(formatScheduledFor(at(2027, 1, 5, 9), now)).toMatch(/2027/);
  });
  it("writes a later day out, never abbreviated", () => {
    expect(formatScheduledFor(at(2026, 11, 20, 9), now)).toMatch(
      /^Friday, November 20 at 9:00\sAM$/,
    );
  });
});

describe("scheduleTimeProblem", () => {
  const now = at(2026, 11, 11, 22);
  it("refuses the past, past 120 days, and no time at all", () => {
    expect(scheduleTimeProblem(at(2026, 11, 11, 21), now)).toMatch(/future/);
    expect(scheduleTimeProblem(at(2027, 3, 20), now)).toMatch(/120/);
    expect(scheduleTimeProblem(new Date(Number.NaN), now)).toMatch(/Pick/);
    expect(scheduleTimeProblem(at(2026, 11, 12, 9), now)).toBeNull();
  });
});

describe("sendLaterPresets", () => {
  it("offers in an hour, in whole minutes, then today's presets", () => {
    const presets = sendLaterPresets(new Date(2026, 10, 11, 22, 15, 42, 500));
    expect(presets.map((p) => p.key)).toEqual(["hour", "tomorrow", "monday"]);
    expect(presets[0]).toMatchObject({ label: SCHEDULE_COPY.inAnHour });
    expect(presets[0]?.at).toEqual(at(2026, 11, 11, 23, 15));
    expect(presets[1]?.at).toEqual(at(2026, 11, 12, 9));
  });
});

describe("sendLaterRefusal", () => {
  const ok = {
    text: "dues close friday",
    files: 0,
    uploading: false,
    command: false,
    asksFrapp: false,
    offline: false,
  };

  it("takes words, or files alone", () => {
    expect(sendLaterRefusal(ok)).toBeNull();
    expect(sendLaterRefusal({ ...ok, text: " ", files: 1 })).toBeNull();
  });

  it("says why in today's order: offline, uploading, a command, a question for Frapp, nothing", () => {
    expect(sendLaterRefusal({ ...ok, offline: true, uploading: true })).toBe(
      SCHEDULE_COPY.offline,
    );
    expect(sendLaterRefusal({ ...ok, uploading: true, command: true })).toBe(
      SCHEDULE_COPY.uploading,
    );
    expect(sendLaterRefusal({ ...ok, command: true, asksFrapp: true })).toBe(
      SCHEDULE_COPY.command,
    );
    expect(sendLaterRefusal({ ...ok, asksFrapp: true })).toBe(
      SCHEDULE_COPY.askFrapp,
    );
    expect(sendLaterRefusal({ ...ok, text: "  " })).toBe(SCHEDULE_COPY.empty);
  });

  it("says a failed photo in today's phone words, apart from one still going up", () => {
    expect(
      sendLaterRefusal({ ...ok, uploading: true, failedUpload: true }),
    ).toBe("A photo didn't upload. Tap it to try again, or remove it.");
    expect(
      sendLaterRefusal({ ...ok, failedUpload: false, uploading: true }),
    ).toBe(SCHEDULE_COPY.uploading);
  });
});

describe("scheduledLine", () => {
  const now = at(2026, 11, 11, 15);

  it("is nothing while nothing waits", () => {
    expect(scheduledLine([], now)).toBeNull();
  });

  it("counts them, says when the soonest goes mid-sentence, and how many didn't send", () => {
    expect(
      scheduledLine(
        [
          { status: "pending", send_at: at(2026, 11, 13, 9).toISOString() },
          { status: "pending", send_at: at(2026, 11, 12, 9).toISOString() },
          { status: "failed", send_at: at(2026, 11, 11, 12).toISOString() },
        ],
        now,
      ),
    ).toEqual({
      label: "3 scheduled messages · next tomorrow at 9:00 AM",
      failed: 1,
    });
    expect(
      scheduledLine(
        [{ status: "failed", send_at: at(2026, 11, 11, 12).toISOString() }],
        now,
      ),
    ).toEqual({ label: "1 scheduled message", failed: 1 });
  });
});

describe("scheduledSoonestFirst", () => {
  it("orders by time, leaving the rows given alone", () => {
    const rows = [
      { id: "b", send_at: at(2026, 11, 13).toISOString() },
      { id: "a", send_at: at(2026, 11, 12).toISOString() },
    ];
    expect(scheduledSoonestFirst(rows).map((row) => row.id)).toEqual([
      "a",
      "b",
    ]);
    expect(rows[0]?.id).toBe("b");
  });
});

describe("scheduleParts and scheduleAtParts", () => {
  it("round-trip a local time through a date field and a time field", () => {
    const parts = scheduleParts(at(2026, 3, 8, 7, 5));
    expect(parts).toEqual({ date: "2026-03-08", time: "07:05" });
    expect(scheduleAtParts(parts.date, parts.time)).toEqual(
      at(2026, 3, 8, 7, 5),
    );
  });

  it("read an empty field as no time", () => {
    expect(Number.isNaN(scheduleAtParts("", "09:00").getTime())).toBe(true);
    expect(Number.isNaN(scheduleAtParts("2026-03-08", "").getTime())).toBe(
      true,
    );
  });
});
