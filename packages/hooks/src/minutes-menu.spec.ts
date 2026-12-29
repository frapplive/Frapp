import { describe, expect, it } from "vitest";
import { eventMenuEntries } from "./event-menu";
import {
  localMoment,
  minutesDeleteLine,
  minutesDetailsDraftOf,
  minutesDetailsSave,
  minutesMenuKeys,
  minutesMenuLabel,
  minutesMenuParts,
  moveMinutesStart,
  setMinutesEnd,
} from "./minutes-menu";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const PAST = {
  event_id: "e1",
  event_start_time: "2026-12-06T23:00:00Z",
  event_end_time: "2026-12-07T00:00:00Z",
  transcript: "Speaker 1: hello",
};

describe("minutesMenuKeys (#7897 row 11)", () => {
  it("gives a member who only reads Copy link, and on the event page the transcript", () => {
    const reader = { ...PAST, can_edit: false, can_delete: false };
    expect(
      minutesMenuKeys(reader, {
        view: "editor",
        canEditEvents: false,
        now: NOW,
      }),
    ).toEqual(["copyLink", "openEvent"]);
    expect(
      minutesMenuKeys(reader, {
        view: "event",
        canEditEvents: false,
        now: NOW,
      }),
    ).toEqual(["copyLink", "transcript"]);
  });

  it("gives a committee chair who may edit the minutes their edits, not Delete or attendance", () => {
    const chair = {
      ...PAST,
      status: "posted",
      can_edit: true,
      can_delete: false,
    };
    expect(
      minutesMenuKeys(chair, { view: "event", canEditEvents: false, now: NOW }),
    ).toEqual(["details", "edit", "copyLink", "sendInChat", "transcript"]);
    // A draft is written on that page itself.
    expect(
      minutesMenuKeys(
        { ...chair, status: "draft" },
        { view: "event", canEditEvents: false, now: NOW },
      ),
    ).toEqual(["details", "copyLink", "transcript"]);
    expect(
      minutesMenuKeys(chair, {
        view: "editor",
        canEditEvents: false,
        now: NOW,
      }),
    ).toEqual(["details", "copyLink", "sendInChat", "openEvent"]);
  });

  it("gives an exec every row, Delete last, and Mark who was there once the meeting ended", () => {
    const exec = { ...PAST, can_edit: true, can_delete: true };
    expect(
      minutesMenuKeys(exec, { view: "editor", canEditEvents: true, now: NOW }),
    ).toEqual(["details", "attendance", "copyLink", "openEvent", "delete"]);
    expect(
      minutesMenuKeys(exec, {
        view: "editor",
        canEditEvents: true,
        now: Date.parse("2026-12-06T23:30:00Z"),
      }),
    ).not.toContain("attendance");
  });

  it("leaves out the event's rows for minutes with no meeting, and edits while posting", () => {
    const loose = {
      ...PAST,
      event_id: null,
      can_edit: true,
      can_delete: true,
    };
    expect(
      minutesMenuKeys(loose, {
        view: "editor",
        canEditEvents: true,
        posting: true,
        now: NOW,
      }),
    ).toEqual(["copyLink", "delete"]);
  });

  it("draws no transcript row without one", () => {
    expect(
      minutesMenuKeys(
        { ...PAST, transcript: "  " },
        { view: "event", canEditEvents: false, now: NOW },
      ),
    ).toEqual(["copyLink"]);
  });

  it("puts Send in chat beside Copy link on posted minutes only (#8187)", () => {
    const reader = { ...PAST, can_edit: false, can_delete: false };
    const options = { view: "event" as const, canEditEvents: false, now: NOW };
    expect(minutesMenuKeys({ ...reader, status: "posted" }, options)).toEqual([
      "copyLink",
      "sendInChat",
      "transcript",
    ]);
    expect(minutesMenuKeys({ ...reader, status: "draft" }, options)).toEqual([
      "copyLink",
      "transcript",
    ]);
    expect(minutesMenuLabel("sendInChat", "editor")).toBe("Send in chat");
    expect(minutesMenuLabel("sendInChat", "event")).toBe(
      "Send minutes in chat",
    );
  });

  it("names the minutes' link beside the event's on the event page", () => {
    expect(minutesMenuLabel("copyLink", "event")).toBe("Copy minutes link");
    expect(minutesMenuLabel("copyLink", "editor")).toBe("Copy link");
    expect(minutesMenuLabel("delete", "event")).toBe("Delete minutes");
    // The event page's own Edit owns the name and time there (sweep 12-14).
    expect(minutesMenuLabel("details", "event")).toBe("Change minutes type");
    expect(minutesMenuLabel("details", "editor")).toBe("Edit details");
  });

  it("puts Delete minutes after the event's Delete, behind one line", () => {
    const { rows, last } = minutesMenuParts(["details", "copyLink", "delete"]);
    const entries = eventMenuEntries(
      ["edit", "copyLink", "delete"],
      (key) => `event:${key}`,
      rows.map((key) => `minutes:${key}`),
      last.map((key) => `minutes:${key}`),
    );
    expect(entries).toEqual([
      "event:edit",
      "event:copyLink",
      "minutes:details",
      "minutes:copyLink",
      "separator",
      "event:delete",
      "minutes:delete",
    ]);
    // A viewer who can't delete the event still gets the line before the
    // minutes' Delete.
    expect(
      eventMenuEntries(["copyLink"], (key) => key, [], ["minutes:delete"]),
    ).toEqual(["copyLink", "separator", "minutes:delete"]);
  });

  it("asks before a delete by which meeting's they are, as weekly ones share a name", () => {
    expect(
      minutesDeleteLine(
        {
          event_name: "Chapter Meeting",
          event_start_time: localMoment("2026-12-06", "18:00")!.toISOString(),
        },
        new Date(NOW),
      ),
    ).toBe("Chapter Meeting · Sunday, December 6");
  });

  it("gives a draft with no meeting no day, as it only holds when it was begun", () => {
    const begun = {
      event_name: "Exec notes",
      event_start_time: localMoment("2026-12-06", "18:00")!.toISOString(),
      event_id: null,
    };
    expect(
      minutesDeleteLine({ ...begun, status: "draft" }, new Date(NOW)),
    ).toBe("Exec notes");
    // Posted ones whose meeting was deleted keep the day it was on.
    expect(
      minutesDeleteLine({ ...begun, status: "posted" }, new Date(NOW)),
    ).toBe("Exec notes · Sunday, December 6");
  });
});

describe("Edit details' save rule", () => {
  const meeting = {
    event_name: "Chapter",
    event_start_time: localMoment("2026-12-06", "18:00")!.toISOString(),
    event_end_time: localMoment("2026-12-06", "19:30")!.toISOString(),
    meeting_type: "chapter",
    other_label: null,
  };
  const stored = minutesDetailsDraftOf(meeting);
  const editor = { canEditEvent: true, timesShown: true };

  it("sends nothing when nothing changed", () => {
    expect(minutesDetailsSave(stored, stored, editor)).toEqual({
      problem: null,
      eventPatch: null,
      type: null,
    });
  });

  it("sends only the trimmed new name", () => {
    expect(
      minutesDetailsSave({ ...stored, name: " Chapter 12 " }, stored, editor)
        .eventPatch,
    ).toEqual({ name: "Chapter 12" });
  });

  it("rolls an end past midnight on Dec 31 into the next year", () => {
    expect(localMoment("2026-12-31", "01:00", 1)?.getFullYear()).toBe(2027);
    const eve = minutesDetailsDraftOf({
      ...meeting,
      event_start_time: localMoment("2026-12-31", "22:00")!.toISOString(),
      event_end_time: localMoment("2027-01-01", "01:00")!.toISOString(),
    });
    expect(eve.endDays).toBe(1);
    const moved = moveMinutesStart(eve, { start: "21:00" });
    expect(minutesDetailsSave(moved, eve, editor).eventPatch).toEqual({
      start_time: localMoment("2026-12-31", "21:00")!.toISOString(),
      end_time: localMoment("2027-01-01", "00:00")!.toISOString(),
    });
  });

  it("holds Save on a cleared start", () => {
    expect(
      minutesDetailsSave({ ...stored, start: "" }, stored, editor).problem,
    ).toBe("startRequired");
  });

  it("holds Save on an empty name", () => {
    expect(
      minutesDetailsSave({ ...stored, name: "  " }, stored, editor).problem,
    ).toBe("nameRequired");
  });

  it("keeps the meeting's length when its start moves, and sends both times", () => {
    const moved = moveMinutesStart(stored, { start: "19:00" });
    expect(moved.end).toBe("20:30");
    expect(minutesDetailsSave(moved, stored, editor).eventPatch).toEqual({
      start_time: localMoment("2026-12-06", "19:00")!.toISOString(),
      end_time: localMoment("2026-12-06", "20:30")!.toISOString(),
    });
  });

  it("runs an end before the start past midnight", () => {
    const late = setMinutesEnd(stored, "01:00");
    expect(late.endDays).toBe(1);
    expect(minutesDetailsSave(late, stored, editor).eventPatch).toEqual({
      end_time: localMoment("2026-12-07", "01:00")!.toISOString(),
    });
  });

  it("never sends times for a dated event, or anything of the event for a viewer who can't edit it", () => {
    const moved = {
      ...moveMinutesStart(stored, { start: "19:00" }),
      name: "X",
    };
    expect(
      minutesDetailsSave(moved, stored, {
        canEditEvent: true,
        timesShown: false,
      }).eventPatch,
    ).toEqual({ name: "X" });
    expect(
      minutesDetailsSave(moved, stored, {
        canEditEvent: false,
        timesShown: false,
      }).eventPatch,
    ).toBeNull();
  });

  it("sends the kind only when it changed, its label compared trimmed", () => {
    const other = {
      ...stored,
      type: { meeting_type: "other" as const, other_label: "Retreat" },
    };
    expect(minutesDetailsSave(other, stored, editor).type).toEqual(other.type);
    const storedOther = { ...stored, type: other.type };
    expect(
      minutesDetailsSave(
        { ...storedOther, type: { ...other.type, other_label: " Retreat " } },
        storedOther,
        editor,
      ).type,
    ).toBeNull();
  });
});
