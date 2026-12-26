import { describe, expect, it } from "vitest";
import {
  EVENT_PAGE_WORDS,
  eventPageLabels,
  eventPeopleCount,
  eventPersonStatus,
  eventPageWhen,
  eventStartNow,
  filterEventPeople,
  myExcuseCard,
  type EventDetail,
  type EventPagePerson,
} from "./event-page";

/**
 * The event page's lines (3A6, #7005; R3Event, R3Phones), which web and the
 * phone both draw. Dates are built on the local clock, so the days read the
 * same in any time zone.
 */

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute);

const timed = (start: Date, end: Date) => ({
  timing: "timed",
  start_time: start.toISOString(),
  end_time: end.toISOString(),
});

const person = (
  userId: string,
  came: boolean,
  excused = false,
): EventPagePerson => ({
  userId,
  name: userId,
  avatarUrl: null,
  came,
  late: false,
  excused,
});

describe("eventPageWhen", () => {
  const event = timed(at(6, 18, 48), at(6, 19, 48));

  it("says Today before the date on the day", () => {
    expect(eventPageWhen(event, at(6, 9))).toEqual({
      day: "Today, Sunday, December 6",
      time: expect.stringMatching(/^6:48\s?–\s?7:48\sPM$/),
    });
  });

  it("says Tomorrow the day before", () => {
    expect(eventPageWhen(event, at(5, 9))?.day).toMatch(/^Tomorrow, Sunday/);
  });

  it("says the date alone further off", () => {
    expect(eventPageWhen(event, at(3, 9))?.day).toBe("Sunday, December 6");
  });

  it("says until when while it is on, from its start to its end", () => {
    const day = (now: Date) => eventPageWhen(event, now)?.day;
    expect(eventPageWhen(event, at(6, 18, 48))).toEqual({
      day: expect.stringMatching(/^Now, until 7:48\sPM$/),
      time: null,
    });
    expect(day(at(6, 18, 47))).toBe("Today, Sunday, December 6");
    expect(day(at(6, 19, 48))).toBe("Today, Sunday, December 6");
  });

  it("says the hour it ends past midnight, and the day of one that lasts days, as Calendar does", () => {
    const late = timed(at(6, 22), at(7, 1));
    expect(eventPageWhen(late, at(6, 23))?.day).toMatch(
      /^Now, until 1(:00)?\sAM$/,
    );
    const retreat = timed(at(4, 17), at(6, 12));
    expect(eventPageWhen(retreat, at(4, 18))?.day).toBe(
      "Now, until Sunday, December 6",
    );
  });

  // An all-day event is its days, never the saver's midnight in
  // `start_time` (here a midnight a day earlier than its date).
  it("reads an all-day event's day from its date", () => {
    const allDay = {
      timing: "all_day",
      start_date: "2026-12-06",
      end_date: "2026-12-06",
      start_time: at(5, 0).toISOString(),
      end_time: at(6, 0).toISOString(),
    };
    expect(eventPageWhen(allDay, at(6, 9))).toEqual({
      day: "Today, Sunday, December 6",
      time: "All day",
    });
    expect(eventPageWhen(allDay, at(5, 9))?.day).toMatch(/^Tomorrow, /);
  });

  it("is null for an event with no time it can read", () => {
    expect(
      eventPageWhen(
        { timing: "timed", start_time: "", end_time: "" },
        at(3, 9),
      ),
    ).toBeNull();
  });
});

describe("eventPersonStatus (#7897)", () => {
  const person = { came: false, late: false, excused: false };
  it("says each mark on the roster, and nothing on Who's coming", () => {
    expect(
      eventPersonStatus({ ...person, came: true }, "live", "roster"),
    ).toEqual({ status: "done", word: "Here" });
    expect(
      eventPersonStatus({ ...person, came: true }, "past", "roster"),
    ).toEqual({ status: "done", word: "Came" });
    expect(
      eventPersonStatus(
        { came: true, late: true, excused: false },
        "past",
        "roster",
      ),
    ).toEqual({ status: "late", word: "Late" });
    expect(
      eventPersonStatus({ ...person, excused: true }, "past", "roster"),
    ).toEqual({ status: "excused", word: "Excused" });
    expect(eventPersonStatus(person, "past", "roster")).toEqual({
      status: "absent",
      word: "Didn't come",
    });
    expect(eventPersonStatus(person, "live", "roster")).toBeNull();
    expect(
      eventPersonStatus({ ...person, came: true }, "past", "invitees"),
    ).toBeNull();
  });
});

describe("eventPageLabels", () => {
  it("prints its type, required, how often, the points and tentative, in order", () => {
    expect(
      eventPageLabels({
        type: "Chapter",
        required: true,
        cadence: "Every Sunday",
        points: 10,
        tentative: true,
      }),
    ).toEqual([
      { word: "Chapter", ink: "plain" },
      { word: "Required", ink: "bad" },
      { word: "Repeats every Sunday", ink: "plain" },
      { word: "10 points", ink: "plain" },
      { word: "Tentative", ink: "plain" },
    ]);
  });

  it("says only what it was worth once it is over", () => {
    expect(
      eventPageLabels({
        type: "Chapter",
        required: true,
        points: 10,
        over: true,
      }),
    ).toEqual([{ word: "10 points", ink: "plain" }]);
    expect(eventPageLabels({ required: true, over: true })).toEqual([]);
  });

  it("leaves out no points", () => {
    expect(eventPageLabels({ required: false, points: 0 })).toEqual([]);
  });
});

describe("filterEventPeople", () => {
  const people = [
    person("here", true),
    person("late", true),
    person("excused", false, true),
    person("missing", false),
  ];

  it("splits Here and Absent, the excused in neither", () => {
    expect(filterEventPeople(people, "all")).toHaveLength(4);
    expect(filterEventPeople(people, "here").map((p) => p.userId)).toEqual([
      "here",
      "late",
    ]);
    expect(filterEventPeople(people, "not_here").map((p) => p.userId)).toEqual([
      "missing",
    ]);
  });

  it("counts who is here from the same people, and how far along that is", () => {
    expect(eventPeopleCount(people, "live")).toEqual({
      words: "2 of 4 here · 1 excused",
      share: 0.5,
    });
    expect(eventPeopleCount(people, "past")).toEqual({
      words: "2 of 4 came",
      share: null,
    });
    expect(eventPeopleCount([], "live").share).toBeNull();
  });
});

describe("myExcuseCard", () => {
  const now = at(6, 15);
  const sent = (status: "PENDING" | "APPROVED" | "DECLINED") =>
    ({
      kind: "sent",
      status,
      reason: "Family event out of town.",
      title: "",
      detail:
        status === "DECLINED" ? "You're still expected at this event." : null,
      canWithdraw: status !== "DECLINED",
      canEdit: status === "PENDING",
    }) as const;

  it("passes an offer and nothing through", () => {
    expect(myExcuseCard({ kind: "offer" }, null, null, now)).toEqual({
      kind: "offer",
    });
    expect(myExcuseCard({ kind: "none" }, null, null, now)).toEqual({
      kind: "none",
    });
  });

  it("says a waiting one was sent and who it waits on", () => {
    const card = myExcuseCard(
      sent("PENDING"),
      { created_at: at(6, 14, 10).toISOString() },
      "Tess Vaughn",
      now,
    );
    expect(card).toMatchObject({
      kind: "sent",
      title: EVENT_PAGE_WORDS.mine.PENDING,
      reason: "Family event out of town.",
      canEdit: true,
      canWithdraw: true,
    });
    expect(card.kind === "sent" && card.meta).toMatch(
      /^Sent today at 2:10\sPM · Waiting on Tess Vaughn$/,
    );
  });

  it("names the officers when nobody receives it by name", () => {
    const card = myExcuseCard(
      sent("PENDING"),
      { created_at: at(6, 14, 10).toISOString() },
      null,
      now,
    );
    expect(card.kind === "sent" && card.meta).toMatch(
      /Waiting on the officers$/,
    );
  });

  it("says a declined one wasn't accepted, and why they're still expected", () => {
    const card = myExcuseCard(
      sent("DECLINED"),
      { created_at: at(5, 9).toISOString() },
      "Tess Vaughn",
      now,
    );
    expect(card).toMatchObject({
      title: EVENT_PAGE_WORDS.mine.DECLINED,
      meta: null,
      detail: "You're still expected at this event.",
      canEdit: false,
    });
  });
});

describe("eventStartNow (Paul, 2026-12-15)", () => {
  const event = {
    id: "e1",
    name: "Cabinet",
    start_time: "2026-12-15T23:00:00Z",
    end_time: "2026-12-16T00:00:00Z",
    check_in_opens_minutes: 10,
    timing: "timed",
    calendar_only: false,
  } as unknown as EventDetail;
  const before = (minutes: number) =>
    new Date(Date.parse("2026-12-15T23:00:00Z") - minutes * 60_000);

  it("asks whoever may edit it, with how early, in the two hours before", () => {
    const view = eventStartNow(event, "upcoming", true, before(19));
    expect(view?.question).toMatch(/^Start Cabinet at .+\?$/);
    expect(view?.detail).toBe("19 minutes early");
    expect(eventStartNow(event, "upcoming", true, before(1))).toBeNull();
  });

  it("isn't offered a day early, to a member, or once it is on", () => {
    expect(eventStartNow(event, "upcoming", true, before(180))).toBeNull();
    expect(eventStartNow(event, "upcoming", false, before(19))).toBeNull();
    expect(eventStartNow(event, "live", true, before(19))).toBeNull();
  });

  it("isn't offered on an event that takes no attendance", () => {
    const calendar = { ...event, calendar_only: true } as EventDetail;
    expect(eventStartNow(calendar, "upcoming", true, before(19))).toBeNull();
    const allDay = { ...event, timing: "all_day" } as EventDetail;
    expect(eventStartNow(allDay, "upcoming", true, before(19))).toBeNull();
  });
});
