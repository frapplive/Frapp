import { describe, expect, it } from "vitest";
import type { CouncilVisit } from "./council-visits";
import { homeEventLabel, homeEventTicket, nowOrNext } from "./now-or-next";
import type { EventType } from "./use-event-types";
import type { EventNow } from "./use-events-now";

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute);

const meeting = (overrides: Partial<EventNow> = {}): EventNow =>
  ({
    id: "chapter",
    name: "Chapter meeting",
    event_type_id: "meeting",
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
    event_type_id: "social",
    location: "Chapter house",
    start_time: at(22, 17).toISOString(),
    end_time: at(22, 18).toISOString(),
  },
];

const types = [
  { id: "meeting", name: "Chapter meeting", color_key: "amber" },
  { id: "social", name: "Social", color_key: "pink" },
] as EventType[];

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
  my_check_in_at: null,
  council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
} as unknown as CouncilVisit;

describe("nowOrNext (#8304)", () => {
  it("is the event under way, until when and where, in Up next's place", () => {
    expect(nowOrNext([meeting()], upcoming, at(21, 19, 6), { types })).toEqual({
      kind: "now",
      rows: [
        {
          eventId: "chapter",
          title: "Chapter meeting",
          time: "7:00 PM",
          place: "Until 8:30 PM · Great Hall",
          picture: "gavel",
          color: "amber",
          marked: false,
          council: null,
        },
      ],
    });
  });

  it("labels it with the member's own mark once it is taken", () => {
    const marked = nowOrNext(
      [meeting({ checked_in: true })],
      upcoming,
      at(21, 19, 6),
    )!.rows[0]!;
    expect(homeEventTicket(marked).label).toEqual({
      word: "Checked in",
      ink: "good",
    });
    expect(homeEventLabel(marked)).toBe(
      "Chapter meeting, 7:00 PM, Until 8:30 PM · Great Hall, Checked in",
    );
  });

  it("is a row for each of two events on at once", () => {
    const both = [meeting(), meeting({ id: "table", location: null })];
    const now = nowOrNext(both, upcoming, at(21, 19, 6));
    expect(now?.rows.map((row) => row.place)).toEqual([
      "Until 8:30 PM · Great Hall",
      "Until 8:30 PM",
    ]);
  });

  it("gives the place back to the next event as the last one ends", () => {
    expect(nowOrNext([meeting()], upcoming, at(21, 20, 30), { types })).toEqual(
      {
        kind: "next",
        rows: [
          {
            eventId: "exec",
            title: "Exec board sync",
            time: "5:00 PM",
            place: "Tomorrow · Chapter house",
            picture: "board",
            color: "pink",
            marked: false,
            council: null,
          },
        ],
      },
    );
  });

  it("is plain paper until its type's color is known", () => {
    expect(nowOrNext([], upcoming, at(21, 12))?.rows[0]).toMatchObject({
      color: "plain",
    });
  });

  it("says all day on the stub of one that has no hour, and its day beside it", () => {
    const founders = {
      ...upcoming[0],
      timing: "all_day",
      start_date: "2026-12-22",
      end_date: "2026-12-22",
      start_time: at(22, 0).toISOString(),
    };
    expect(nowOrNext([], [founders], at(21, 12))?.rows[0]).toMatchObject({
      time: "All day",
      place: "Tomorrow · Chapter house",
    });
  });

  it("says whose a council's is on its ticket", () => {
    const [row] = nowOrNext([], [], at(21, 12), {
      visits: [visit],
      manages: false,
    })!.rows;
    expect(homeEventTicket(row!).place).toMatch(/^IFC · /);
    expect(homeEventLabel(row!)).toContain("Interfraternity Council");
  });

  it("lists the council's next event with the chapter's, the sooner first", () => {
    const next = nowOrNext([], upcoming, at(21, 12), {
      visits: [visit],
      manages: false,
    });
    expect(next?.rows).toEqual([
      expect.objectContaining({
        eventId: "workshop",
        time: "3:00 PM",
        place: "Tomorrow · 8 from us",
        picture: "columns",
        council: visit.council,
      }),
      expect.objectContaining({ eventId: "exec", council: null }),
    ]);
    expect(homeEventLabel(next!.rows[0]!)).toContain("Interfraternity Council");
    const on = nowOrNext([], upcoming, at(22, 15, 30), {
      visits: [visit],
      manages: false,
    });
    expect(on).toMatchObject({
      kind: "now",
      rows: [{ eventId: "workshop", place: "Until 4:00 PM · Union 214" }],
    });
  });

  it("is nothing with nothing on and nothing ahead", () => {
    expect(nowOrNext([], [], at(21, 12))).toBeNull();
    expect(nowOrNext(undefined, undefined, at(21, 12))).toBeNull();
  });
});
