import { describe, expect, it } from "vitest";
import type { MinutesPeople } from "./event-minutes";
import { countOpensPeople, eventOver } from "./event-over";

const now = new Date(2026, 11, 26, 12);

const person = (userId: string, came: boolean) => ({
  userId,
  name: userId,
  avatarUrl: null,
  came,
  late: false,
  excused: false,
});

function page(over: Partial<Parameters<typeof eventOver>[0]> = {}) {
  return {
    event: {
      start_time: new Date(2026, 11, 19, 19).toISOString(),
      location: " Chapter Room ",
    },
    phase: "past",
    ticket: { color: "lime", picture: null },
    count: { words: "18 of 23 came", share: null },
    countComing: null,
    people: null,
    labels: [{ word: "10 points", ink: "plain" }],
    ...over,
  } as unknown as Parameters<typeof eventOver>[0];
}

const read = (userIds: string[]): MinutesPeople => ({
  status: "ready",
  missed: [],
  came: userIds.map((userId) => ({ ...person(userId, true), status: "here" })),
});

describe("eventOver", () => {
  it("is the day's ticket: its date, when it was, where, and what it was worth", () => {
    expect(eventOver(page(), null, now)).toEqual({
      color: "lime",
      day: { month: "Dec", date: "19" },
      when: "Saturday at 7:00 PM",
      place: "Chapter Room",
      count: "18 of 23 came",
      faces: [],
      labels: [{ word: "10 points", ink: "plain" }],
    });
  });

  it("is nothing while the event is still to come, or on", () => {
    expect(eventOver(page({ phase: "live" }), null, now)).toBeNull();
    expect(eventOver(page({ phase: "upcoming" }), null, now)).toBeNull();
  });

  it("shows up to four who came, from the roster or else the minutes", () => {
    const rows = ["a", "b", "c", "d", "e"].map((id) => person(id, id !== "b"));
    const roster = page({
      people: { kind: "roster", rows, count: "5 people" },
    } as never);
    expect(eventOver(roster, null, now)?.faces.map((p) => p.userId)).toEqual([
      "a",
      "c",
      "d",
      "e",
    ]);
    const member = page({ count: null });
    const over = eventOver(member, read(["x", "y"]), now);
    expect(over?.faces.map((p) => p.userId)).toEqual(["x", "y"]);
    expect(over?.count).toBe("2 came");
  });

  it("opens who came from the count, only once there is one", () => {
    const opens = (over: Parameters<typeof page>[0]) =>
      countOpensPeople(eventOver(page(over), null, now));
    expect(opens({ countComing: "coming" })).toBe(false);
    expect(opens({ count: null })).toBe(false);
    expect(opens({})).toBe(!!eventOver(page({}), null, now)?.count);
    expect(countOpensPeople(null)).toBe(false);
  });

  it("holds the count's place while it is read, and says none when nobody can say", () => {
    expect(eventOver(page({ countComing: "coming" }), null, now)?.count).toBe(
      "coming",
    );
    expect(eventOver(page({ count: null }), null, now)?.count).toBeNull();
  });
});
