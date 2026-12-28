import { describe, expect, it } from "vitest";
import { hoverWordProblem } from "@repo/validation";
import {
  formatScheduledFor,
  pickedDayRange,
  pickedTimeProblem,
  pickedTimeWord,
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduledLine,
  scheduledMessageExtras,
  scheduledSoonestFirst,
  scheduleDayRange,
  scheduleParts,
  scheduleTimeProblem,
  scheduleTimeWord,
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

  it("takes the next moment, and says the same as the held button's word", () => {
    const next = new Date(now.getTime() + 1);
    expect(scheduleTimeProblem(next, now)).toBeNull();
    expect(scheduleTimeWord(next, now)).toBeNull();
    expect(scheduleTimeWord(now, now)).toBe("Time already passed");
    expect(scheduleTimeWord(at(2027, 3, 20), now)).toBe("Over 120 days away");
    expect(scheduleTimeWord(new Date(Number.NaN), now)).toBe(
      "Date and time needed",
    );
  });
});

describe("a picked time with limits of its own", () => {
  const now = at(2026, 11, 11, 22);
  const limits = { minutes: 5, days: 14 };
  const said = (when: Date) => [
    pickedTimeProblem(when, now, limits),
    pickedTimeWord(when, now, limits),
  ];

  it("offers today through the furthest day", () => {
    expect(pickedDayRange(now, 14)).toEqual({
      first: "2026-11-11",
      last: "2026-11-25",
    });
  });

  it("says a time too soon apart from one gone by", () => {
    expect(said(at(2026, 11, 11, 21))).toEqual([
      "Pick a time in the future.",
      "Time already passed",
    ]);
    expect(said(at(2026, 11, 11, 22, 4))).toEqual([
      "Pick a time at least 5 minutes away.",
      "Under 5 minutes away",
    ]);
    expect(said(at(2026, 11, 11, 22, 5))).toEqual([null, null]);
  });

  it("takes the last moment of the furthest day ahead, and none after", () => {
    expect(said(at(2026, 11, 25, 22))).toEqual([null, null]);
    expect(said(at(2026, 11, 25, 22, 1))).toEqual([
      "Pick a time within 14 days.",
      "Over 14 days away",
    ]);
  });

  it("lets a control word its own", () => {
    const own = { missing: "Pick a time", far: "Over 2 weeks" };
    expect(pickedTimeWord(new Date(Number.NaN), now, limits, own)).toBe(
      "Pick a time",
    );
    expect(pickedTimeWord(at(2027, 1, 1), now, limits, own)).toBe(
      "Over 2 weeks",
    );
  });

  it("fits a hover word every time", () => {
    for (const when of [
      new Date(Number.NaN),
      at(2026, 11, 11, 21),
      at(2026, 11, 11, 22, 4),
      at(2027, 1, 1),
    ]) {
      const word = pickedTimeWord(when, now, limits) ?? "";
      expect(hoverWordProblem(word), word).toBeNull();
    }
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
    ).toBe("A photo didn't upload.");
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

const photo = { filename: "a.jpg", content_type: "image/jpeg" };
const pdf = { filename: "dues.pdf", content_type: "application/pdf" };

describe("scheduledMessageExtras", () => {
  it("is null for plain text", () => {
    expect(
      scheduledMessageExtras({
        attachments: [],
        reply_to_id: null,
        thread_root_id: null,
      }),
    ).toBeNull();
  });

  it("names a reply and counts photos and files apart", () => {
    expect(
      scheduledMessageExtras({
        attachments: [photo, photo, pdf],
        reply_to_id: "m-1",
        thread_root_id: null,
      }),
    ).toBe("Reply · 2 photos · 1 file");
  });

  it("names a thread", () => {
    expect(
      scheduledMessageExtras({
        attachments: [photo],
        reply_to_id: null,
        thread_root_id: "r-1",
      }),
    ).toBe("In a thread · 1 photo");
  });
});
