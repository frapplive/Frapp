import { describe, expect, it } from "vitest";
import type { CouncilVisit } from "./council-visits";
import { nowOrNext } from "./now-or-next";
import type { EventNow } from "./use-events-now";

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute);

const meeting = (overrides: Partial<EventNow> = {}): EventNow =>
  ({
    id: "chapter",
    name: "Chapter meeting",
    location: "Great Hall",
    start_time: at(21, 19).toISOString(),
    end_time: at(21, 20, 30).toISOString(),
    check_in_opens_minutes: 10,
    checked_in: false,
    checked_in_at: null,
    ...overrides,
  }) as EventNow;

const upcoming = [
  {
    id: "exec",
    name: "Exec board sync",
    location: "Chapter house",
    start_time: at(22, 17).toISOString(),
    end_time: at(22, 18).toISOString(),
  },
];

describe("nowOrNext (#8304)", () => {
  it("is the event under way, until when and where, in Up next's place", () => {
    expect(nowOrNext([meeting()], upcoming, at(21, 19, 6))).toEqual({
      kind: "now",
      rows: [
        {
          eventId: "chapter",
          title: "Chapter meeting",
          until: "Until 8:30 PM",
          rest: "Great Hall",
          narrowRest: "Great Hall",
          council: null,
        },
      ],
    });
  });

  it("says the member's own mark in the place's stead once it is taken", () => {
    const marked = meeting({
      checked_in: true,
      checked_in_at: at(21, 19, 4).toISOString(),
    });
    const now = nowOrNext([marked], upcoming, at(21, 19, 6));
    expect(now?.kind === "now" && now.rows[0]).toMatchObject({
      rest: "Checked in 7:04 PM",
      narrowRest: "Checked in",
    });
    const untimed = nowOrNext(
      [meeting({ checked_in: true })],
      [],
      at(21, 19, 6),
    );
    expect(untimed?.kind === "now" && untimed.rows[0]?.rest).toBe("Checked in");
  });

  it("is a row for each of two events on at once", () => {
    const both = [meeting(), meeting({ id: "table", location: null })];
    const now = nowOrNext(both, upcoming, at(21, 19, 6));
    expect(now?.kind === "now" && now.rows.map((row) => row.rest)).toEqual([
      "Great Hall",
      null,
    ]);
  });

  it("gives the place back to the next event as the last one ends", () => {
    expect(nowOrNext([meeting()], upcoming, at(21, 20, 30))).toEqual({
      kind: "next",
      rows: [
        {
          eventId: "exec",
          title: "Exec board sync",
          meta: "Tomorrow 5:00 PM · Chapter house",
          council: null,
        },
      ],
    });
  });

  it("lists the council's next event with the chapter's, the sooner first", () => {
    const visit = {
      id: "workshop",
      name: "Prevention workshop",
      location: "Union 214",
      starts_at: at(22, 15).toISOString(),
      ends_at: at(22, 16).toISOString(),
      need_kind: "number",
      need_value: 8,
      needed: 8,
      going: 0,
      my_pick: null,
      my_roles: [],
      council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
    } as unknown as CouncilVisit;
    const next = nowOrNext([], upcoming, at(21, 12), {
      visits: [visit],
      manages: false,
    });
    expect(next?.rows).toEqual([
      expect.objectContaining({
        eventId: "workshop",
        meta: expect.stringMatching(/8 from us$/),
        council: visit.council,
      }),
      expect.objectContaining({ eventId: "exec", council: null }),
    ]);
    const on = nowOrNext([], upcoming, at(22, 15, 30), {
      visits: [visit],
      manages: false,
    });
    expect(on).toMatchObject({
      kind: "now",
      rows: [{ eventId: "workshop", rest: "Union 214" }],
    });
  });

  it("is nothing with nothing on and nothing ahead", () => {
    expect(nowOrNext([], [], at(21, 12))).toBeNull();
    expect(nowOrNext(undefined, undefined, at(21, 12))).toBeNull();
  });
});
