import { describe, expect, it } from "vitest";
import { EVENT_PAGE_COPY, eventInvitees, eventPagePhase } from "./event-page";

// FSL Leaders Reception: 5:00 to 6:00 PM, check-in opening 10 minutes early
// and closing 15 minutes after the end.
const start = "2027-01-19T22:00:00.000Z";
const end = "2027-01-19T23:00:00.000Z";
const at = (iso: string) => Date.parse(iso);

describe("eventPagePhase", () => {
  it("is upcoming until check-in opens", () => {
    expect(eventPagePhase(start, end, 10, at("2026-12-22T22:00:00.000Z"))).toBe(
      "upcoming",
    );
    expect(eventPagePhase(start, end, 10, at("2027-01-19T21:49:59.000Z"))).toBe(
      "upcoming",
    );
  });

  it("is live from the opening through the grace after the end", () => {
    expect(eventPagePhase(start, end, 10, at("2027-01-19T21:50:00.000Z"))).toBe(
      "live",
    );
    expect(eventPagePhase(start, end, 10, at("2027-01-19T23:15:00.000Z"))).toBe(
      "live",
    );
  });

  it("is past once check-in has closed", () => {
    expect(eventPagePhase(start, end, 10, at("2027-01-19T23:15:01.000Z"))).toBe(
      "past",
    );
  });

  it("reads times it can't parse as upcoming", () => {
    expect(eventPagePhase(undefined, end, 10, 0)).toBe("upcoming");
    expect(eventPagePhase("soon", end, 10, 0)).toBe("upcoming");
  });
});

describe("eventInvitees", () => {
  const members = [
    { user_id: "a", role_ids: ["exec"] },
    { user_id: "b", role_ids: ["member"] },
    { user_id: "c", role_ids: ["historian"] },
    { user_id: "d", role_ids: null },
  ];

  it("keeps everyone when the event invites everyone", () => {
    expect(eventInvitees({ is_mandatory: true }, members)).toHaveLength(4);
  });

  it("leaves out whoever an older event doesn't hold, unless a role of theirs is named", () => {
    const alum = { user_id: "e", role_ids: ["alumni"] };
    const older = { is_mandatory: true, unheld_role_ids: ["alumni"] };
    // Everyone doesn't reach them: they can't check in and aren't swept.
    expect(eventInvitees(older, [...members, alum])).toHaveLength(4);
    // A role of theirs set apart does.
    expect(
      eventInvitees({ ...older, optional_role_ids: ["alumni"] }, [
        ...members,
        alum,
      ]).map((m) => m.user_id),
    ).toContain("e");
  });

  it("leaves out members with no base role where the event does", () => {
    const event = {
      no_base_role: "not_invited",
      base_role_ids: ["exec", "member", "historian"],
    };
    expect(eventInvitees(event, members).map((m) => m.user_id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("keeps only the listed roles when nobody else is invited", () => {
    const event = {
      required_role_ids: ["exec"],
      optional_role_ids: ["historian"],
      others_invited: false,
    };
    expect(eventInvitees(event, members).map((m) => m.user_id)).toEqual([
      "a",
      "c",
    ]);
  });

  it("drops an excluded role", () => {
    const event = { excluded_role_ids: ["member"], others_invited: true };
    expect(eventInvitees(event, members).map((m) => m.user_id)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });
});

describe("EVENT_PAGE_COPY", () => {
  it("counts people in words", () => {
    expect(EVENT_PAGE_COPY.people(1)).toBe("1 person");
    expect(EVENT_PAGE_COPY.people(15)).toBe("15 people");
  });
});

describe("eventPagePhase, events that take no attendance (#6098)", () => {
  const start = "2026-11-25T18:00:00.000Z";
  const end = "2026-11-25T19:00:00.000Z";
  it("is never live for a calendar-only event", () => {
    const during = Date.parse("2026-11-25T18:30:00.000Z");
    expect(eventPagePhase(start, end, 10, during)).toBe("live");
    expect(
      eventPagePhase(start, end, 10, during, { calendar_only: true }),
    ).toBe("upcoming");
    expect(
      eventPagePhase(start, end, 10, Date.parse("2026-11-25T20:00:00.000Z"), {
        calendar_only: true,
      }),
    ).toBe("past");
  });

  it("follows a TBD event's day", () => {
    const shape = { timing: "time_tbd", start_date: "2026-11-25" };
    expect(
      eventPagePhase(
        null,
        null,
        10,
        new Date(2026, 10, 25, 12).getTime(),
        shape,
      ),
    ).toBe("upcoming");
    expect(
      eventPagePhase(
        null,
        null,
        10,
        new Date(2026, 10, 26, 12).getTime(),
        shape,
      ),
    ).toBe("past");
  });
});
