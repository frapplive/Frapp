import { describe, expect, it } from "vitest";
import { liveMeetingFor } from "./meeting-start";

const hour = 3_600_000;

const fixedNow = Date.parse("2026-11-16T19:30:00Z");
const event = (over: Record<string, unknown>) => ({
  id: "e-1",
  name: "Chapter meeting",
  start_time: new Date(fixedNow - 0.5 * hour).toISOString(),
  end_time: new Date(fixedNow + hour).toISOString(),
  check_in_opens_minutes: 10,
  created_by: "me",
  ...over,
});

/** The live-meeting card goes to the event's creator only (Paul, #5219). */
describe("liveMeetingFor", () => {
  it("finds the viewer's event while its check-in is open", () => {
    expect(
      liveMeetingFor([event({})], "me", new Set(), new Set(), fixedNow)?.id,
    ).toBe("e-1");
  });

  it("ignores someone else's event", () => {
    expect(
      liveMeetingFor(
        [event({ created_by: "them" })],
        "me",
        new Set(),
        new Set(),
        fixedNow,
      ),
    ).toBeNull();
  });

  it("ignores one with minutes, one waved off, and one not on", () => {
    expect(
      liveMeetingFor([event({})], "me", new Set(["e-1"]), new Set(), fixedNow),
    ).toBeNull();
    expect(
      liveMeetingFor([event({})], "me", new Set(), new Set(["e-1"]), fixedNow),
    ).toBeNull();
    expect(
      liveMeetingFor(
        [
          event({
            start_time: new Date(fixedNow + 2 * hour).toISOString(),
            end_time: new Date(fixedNow + 3 * hour).toISOString(),
          }),
        ],
        "me",
        new Set(),
        new Set(),
        fixedNow,
      ),
    ).toBeNull();
    // Closed 15 minutes after its end.
    expect(
      liveMeetingFor(
        [
          event({
            start_time: new Date(fixedNow - 2 * hour).toISOString(),
            end_time: new Date(fixedNow - 0.5 * hour).toISOString(),
          }),
        ],
        "me",
        new Set(),
        new Set(),
        fixedNow,
      ),
    ).toBeNull();
  });

  it("shows ten minutes before the start, when check-in opens", () => {
    expect(
      liveMeetingFor(
        [event({ start_time: new Date(fixedNow + 5 * 60_000).toISOString() })],
        "me",
        new Set(),
        new Set(),
        fixedNow,
      )?.id,
    ).toBe("e-1");
  });

  it("never calls an all-day, time-TBD or calendar-only event a meeting on now (#6098)", () => {
    const on = (over: Record<string, unknown>) =>
      liveMeetingFor([event(over)], "me", new Set(), new Set(), fixedNow);
    expect(on({ timing: "all_day" })).toBeNull();
    expect(on({ timing: "time_tbd" })).toBeNull();
    expect(on({ calendar_only: true })).toBeNull();
    expect(on({ timing: "timed" })?.id).toBe("e-1");
  });

  it("takes the newest start when two of the viewer's meetings are on", () => {
    expect(
      liveMeetingFor(
        [
          event({
            id: "early",
            start_time: new Date(fixedNow - hour).toISOString(),
          }),
          event({ id: "late" }),
        ],
        "me",
        new Set(),
        new Set(),
        fixedNow,
      )?.id,
    ).toBe("late");
  });
});
