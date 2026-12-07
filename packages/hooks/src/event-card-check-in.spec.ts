/**
 * A chat event card's check-in window follows the live event, not the card's
 * creation-time snapshot (#3766).
 */
import { describe, expect, test } from "vitest";
import {
  EVENT_CARD_LIVE_READ_MS,
  eventCardCheckIn,
  eventCardLiveReadId,
  type EventCardCheckInCard,
} from "./event-card-check-in";

/** Posted for 8 PM to 9 PM UTC, with a 10-minute lead. */
const CARD: EventCardCheckInCard = {
  event_id: "evt-1",
  start_time: "2026-11-20T20:00:00.000Z",
  end_time: "2026-11-20T21:00:00.000Z",
  check_in_opens_minutes: 10,
};
/** An officer moved it to 9 PM to 10 PM. */
const MOVED = {
  ...CARD,
  start_time: "2026-11-20T21:00:00.000Z",
  end_time: "2026-11-20T22:00:00.000Z",
};
const at = (iso: string) => new Date(iso);
const pending = { data: undefined, isError: false };

describe("eventCardCheckIn (#3766)", () => {
  test("judges the window by the snapshot while the live read is pending", () => {
    const view = eventCardCheckIn(CARD, pending, at("2026-11-20T20:30:00Z"));
    expect(view).toMatchObject({ source: "snapshot", windowOpen: true });
  });

  test("closes the window the snapshot thinks is open once the event moved later", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: MOVED, isError: false },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ source: "live", windowOpen: false });
  });

  test("opens the window the snapshot thinks is closed once the event moved later", () => {
    const now = at("2026-11-20T21:30:00Z");
    // The snapshot's window closed at 9:15.
    expect(eventCardCheckIn(CARD, pending, now).windowOpen).toBe(false);
    expect(
      eventCardCheckIn(CARD, { data: MOVED, isError: false }, now).windowOpen,
    ).toBe(true);
  });

  test("follows a changed check-in lead", () => {
    const now = at("2026-11-20T19:40:00Z");
    expect(eventCardCheckIn(CARD, pending, now).windowOpen).toBe(false);
    expect(
      eventCardCheckIn(
        CARD,
        { data: { ...CARD, check_in_opens_minutes: 30 }, isError: false },
        now,
      ).windowOpen,
    ).toBe(true);
  });

  test("offers nothing once the event became calendar-only", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: { ...CARD, calendar_only: true }, isError: false },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view.windowOpen).toBe(false);
  });

  test("offers nothing once the read says the event is gone", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: undefined, isError: true, error: { statusCode: 404 } },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ source: "gone", windowOpen: false });
  });

  test("falls back to the snapshot on a failure a retry may clear", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: undefined, isError: true, error: { statusCode: 503 } },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ source: "snapshot", windowOpen: true });
  });
});

describe("eventCardLiveReadId (#3766)", () => {
  const end = new Date(CARD.end_time).getTime();

  test("reads an upcoming or recent card's event", () => {
    expect(eventCardLiveReadId(CARD, at("2026-11-01T00:00:00Z"))).toBe("evt-1");
    expect(
      eventCardLiveReadId(CARD, new Date(end + EVENT_CARD_LIVE_READ_MS)),
    ).toBe("evt-1");
  });

  test("reads nothing for a card whose end is more than a week ago", () => {
    expect(
      eventCardLiveReadId(CARD, new Date(end + EVENT_CARD_LIVE_READ_MS + 1)),
    ).toBe("");
  });

  test("reads nothing when Events is off or the payload didn't read", () => {
    expect(eventCardLiveReadId(CARD, at("2026-11-20T20:30:00Z"), false)).toBe(
      "",
    );
    expect(eventCardLiveReadId(null, at("2026-11-20T20:30:00Z"))).toBe("");
  });
});
