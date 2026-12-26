import { describe, expect, it } from "vitest";
import {
  NO_MEETING,
  newMinutesChoices,
  newMinutesRowMeta,
} from "./new-minutes";

const NOW = Date.parse("2026-12-10T19:00:00Z");
const HOUR = 3_600_000;

function event(id: string, name: string, startsIn: number) {
  return {
    id,
    name,
    start_time: new Date(NOW + startsIn * HOUR).toISOString(),
    end_time: new Date(NOW + (startsIn + 1) * HOUR).toISOString(),
  };
}

function choices(
  events: (ReturnType<typeof event> & { event_type_id?: string })[],
) {
  return newMinutesChoices({
    events,
    meetings: [],
    taken: new Set(),
    now: NOW,
    colourOf: (typeId) => (typeId ? "sky" : "plain"),
  });
}

describe("newMinutesChoices", () => {
  it("draws each as its day's ticket, in its type's color", () => {
    const { rows } = choices([
      { ...event("typed", "Exec Meeting", -48), event_type_id: "t1" },
      event("bare", "Chapter Meeting", -72),
    ]);
    expect(rows.map(({ day, color }) => [day, color])).toEqual([
      [{ month: "Dec", date: "8" }, "sky"],
      [{ month: "Dec", date: "7" }, "plain"],
    ]);
    expect(rows[0]?.when).toMatch(/^Tuesday at /);
  });

  it("says one on now is, and one someone else has minutes for has them", () => {
    const { rows } = newMinutesChoices({
      events: [event("on", "Chapter", -0.5), event("theirs", "Exec", -48)],
      meetings: [],
      taken: new Set(["theirs"]),
      now: NOW,
      colourOf: () => "plain",
    });
    expect(rows.map(newMinutesRowMeta)).toEqual([
      expect.stringMatching(/ · On now$/),
      expect.stringMatching(/ · Has minutes$/),
    ]);
  });

  it("lists the recent meetings newest first and picks the one on now", () => {
    const { rows, likely } = choices([
      event("past", "Exec Meeting", -48),
      event("on", "Chapter Meeting", -0.5),
    ]);
    expect(rows.map(({ eventId }) => eventId)).toEqual(["on", "past"]);
    expect(likely).toBe("on");
  });

  // Frapp must not hold a hearing's words at all (#9005).
  it("neither lists nor picks an event that reads as a Standards hearing, on now or past", () => {
    const hearings = [
      event("on", "Standards Board", -0.5),
      event("past", "J-Board hearing", -48),
    ];
    expect(choices(hearings)).toEqual({ rows: [], likely: NO_MEETING });
    const beside = choices([...hearings, event("exec", "Exec Meeting", -72)]);
    expect(beside.rows.map(({ eventId }) => eventId)).toEqual(["exec"]);
    expect(beside.likely).toBe("exec");
  });
});
