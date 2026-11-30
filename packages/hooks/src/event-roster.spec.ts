import { describe, expect, it } from "vitest";
import {
  eventRosterCounts,
  eventRosterMarks,
  eventRosterRows,
  eventRosterStatusText,
  eventRosterTally,
  eventRosterTick,
  orderEventRoster,
} from "./event-roster";

const members = [
  { user_id: "u-2", display_name: "Marcus Lee" },
  { user_id: "u-1", display_name: "Ava Brooks", avatar_url: "a.png" },
];

describe("eventRosterRows", () => {
  it("lists every member given, by name, unmarked until a row says otherwise", () => {
    const rows = eventRosterRows(members, [
      { user_id: "u-2", status: "LATE", check_in_time: "t" },
    ]);
    expect(rows.map((row) => [row.displayName, row.status])).toEqual([
      ["Ava Brooks", "UNRECORDED"],
      ["Marcus Lee", "LATE"],
    ]);
    expect(rows[0]?.avatarUrl).toBe("a.png");
  });

  it("keeps someone with a row who isn't on the list", () => {
    const rows = eventRosterRows(members, [
      { user_id: "u-9", status: "PRESENT" },
    ]);
    expect(rows).toHaveLength(3);
  });

  it("lays a just-picked answer over the read", () => {
    const rows = eventRosterRows(members, [], { "u-1": "ABSENT" });
    expect(rows[0]?.status).toBe("ABSENT");
  });
});

describe("orderEventRoster and the tally", () => {
  const rows = eventRosterRows(members, [
    { user_id: "u-1", status: "PRESENT" },
  ]);

  it("puts who didn't come first after the event, and keeps name order during it", () => {
    expect(orderEventRoster(rows, "past").map((r) => r.userId)).toEqual([
      "u-2",
      "u-1",
    ]);
    expect(orderEventRoster(rows, "live").map((r) => r.userId)).toEqual([
      "u-1",
      "u-2",
    ]);
  });

  it("says only the states someone is in", () => {
    const counts = eventRosterCounts(rows);
    expect(eventRosterTally(counts, "live")).toEqual([
      { count: 1, label: "present" },
      { count: 1, label: "not here yet" },
    ]);
    expect(eventRosterTally(counts, "past")[1]?.label).toBe("not marked");
  });

  it("offers Absent only on a row that exists", () => {
    expect(eventRosterMarks({ attendanceId: "att-1" })).toContain("ABSENT");
    expect(eventRosterMarks({ attendanceId: null })).toEqual([
      "PRESENT",
      "LATE",
      "EXCUSED",
    ]);
  });

  it("reads a missing row as Not here while live, and Not marked after", () => {
    expect(eventRosterStatusText("UNRECORDED", "live")).toBe("Not here");
    expect(eventRosterStatusText("UNRECORDED", "past")).not.toBe("Not here");
    expect(eventRosterStatusText("PRESENT", "live")).toBe("Present");
  });
});

describe("the roll call (#6288)", () => {
  it("reads who ticked a row, and lays a tick and an untick over the read", () => {
    const rows = eventRosterRows(members, [
      {
        id: "att-2",
        user_id: "u-2",
        status: "PRESENT",
        check_in_time: "t",
        checked_in_by: "officer",
      },
    ]);
    expect(rows[1]?.checkedInBy).toBe("officer");

    const flipped = eventRosterRows(
      members,
      [
        {
          id: "att-2",
          user_id: "u-2",
          status: "PRESENT",
          check_in_time: "t",
          checked_in_by: "officer",
        },
      ],
      { "u-1": "PRESENT", "u-2": "UNRECORDED" },
      "officer",
    );
    expect(flipped.map((row) => [row.status, row.checkedInBy])).toEqual([
      ["PRESENT", "officer"],
      ["UNRECORDED", null],
    ]);
    expect(flipped[1]?.attendanceId).toBeNull();
  });

  const row = (
    status: "PRESENT" | "LATE" | "EXCUSED" | "ABSENT" | "UNRECORDED",
    checkedInBy: string | null = null,
    userId = "u-1",
  ) => ({ userId, status, checkedInBy });

  it("ticks anyone not here yet, during check-in and after", () => {
    expect(eventRosterTick(row("UNRECORDED"), "live", "me")).toEqual({
      ticked: false,
      enabled: true,
    });
    expect(eventRosterTick(row("UNRECORDED"), "past", "me").enabled).toBe(true);
  });

  it("unticks a tick only while check-in is open", () => {
    expect(eventRosterTick(row("PRESENT", "me"), "live", "me")).toEqual({
      ticked: true,
      enabled: true,
    });
    expect(eventRosterTick(row("PRESENT", "me"), "past", "me").enabled).toBe(
      false,
    );
  });

  it("leaves a member's own check-in and other marks to the status menu", () => {
    expect(eventRosterTick(row("PRESENT"), "live", "me")).toEqual({
      ticked: true,
      enabled: false,
    });
    expect(eventRosterTick(row("LATE", "me"), "live", "me")).toEqual({
      ticked: true,
      enabled: false,
    });
    expect(eventRosterTick(row("EXCUSED"), "live", "me")).toEqual({
      ticked: false,
      enabled: false,
    });
  });

  it("never offers the viewer their own row, nor any row before the viewer is known", () => {
    expect(
      eventRosterTick(row("UNRECORDED", null, "me"), "live", "me").enabled,
    ).toBe(false);
    expect(eventRosterTick(row("UNRECORDED"), "live", null).enabled).toBe(
      false,
    );
  });
});
