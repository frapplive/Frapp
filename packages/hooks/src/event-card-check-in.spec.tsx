/**
 * A chat event card's check-in window follows the live event, not the card's
 * creation-time snapshot (#3766).
 */
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  EVENT_CARD_LIVE_READ_MS,
  checkInOpenFor,
  useEventCardEvent,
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
const pending = { data: undefined };

describe("eventCardCheckIn (#3766)", () => {
  test("judges the window by the snapshot while the live read is pending", () => {
    const view = eventCardCheckIn(CARD, pending, at("2026-11-20T20:30:00Z"));
    expect(view).toMatchObject({ source: "snapshot", windowOpen: true });
  });

  test("closes the window the snapshot thinks is open once the event moved later", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: MOVED },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ source: "live", windowOpen: false });
  });

  test("opens the window the snapshot thinks is closed once the event moved later", () => {
    const now = at("2026-11-20T21:30:00Z");
    // The snapshot's window closed at 9:15.
    expect(eventCardCheckIn(CARD, pending, now).windowOpen).toBe(false);
    expect(eventCardCheckIn(CARD, { data: MOVED }, now).windowOpen).toBe(true);
  });

  test("follows a changed check-in lead", () => {
    const now = at("2026-11-20T19:40:00Z");
    expect(eventCardCheckIn(CARD, pending, now).windowOpen).toBe(false);
    expect(
      eventCardCheckIn(
        CARD,
        { data: { ...CARD, check_in_opens_minutes: 30 } },
        now,
      ).windowOpen,
    ).toBe(true);
  });

  test("offers nothing, points and excuse included, once the event became calendar-only", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: { ...CARD, calendar_only: true } },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ windowOpen: false, takesAttendance: false });
  });

  test("takes attendance once a time-TBD card's event got its time", () => {
    const tbd = { ...CARD, timing: "time_tbd", start_date: "2026-11-20" };
    expect(
      eventCardCheckIn(tbd, pending, at("2026-11-20T20:30:00Z")),
    ).toMatchObject({ takesAttendance: false, windowOpen: false });
    expect(
      eventCardCheckIn(tbd, { data: CARD }, at("2026-11-20T20:30:00Z")),
    ).toMatchObject({ takesAttendance: true, windowOpen: true });
  });

  test("offers nothing once the read answered that the event is gone", () => {
    const view = eventCardCheckIn(
      CARD,
      { data: null },
      at("2026-11-20T20:30:00Z"),
    );
    expect(view).toMatchObject({ source: "gone", windowOpen: false });
  });
});

describe("checkInOpenFor", () => {
  const during = at("2026-11-20T20:30:00Z");

  test("is the window for an event that takes attendance", () => {
    expect(checkInOpenFor(CARD, during)).toBe(true);
    expect(checkInOpenFor(CARD, at("2026-11-20T19:49:00Z"))).toBe(false);
  });

  test("is never open for one that takes none, or with an unreadable time", () => {
    expect(checkInOpenFor({ ...CARD, calendar_only: true }, during)).toBe(
      false,
    );
    expect(checkInOpenFor({ ...CARD, start_time: "nope" }, during)).toBe(false);
  });
});

describe("useEventCardEvent (#3766)", () => {
  let queryClient: QueryClient;
  afterEach(() => queryClient.clear());

  function render(status: number | null) {
    queryClient = createTestQueryClient();
    const get = vi.fn(async () =>
      status === null
        ? { data: MOVED, error: undefined, response: { ok: true, status: 200 } }
        : {
            data: undefined,
            error: { statusCode: status, message: "x" },
            response: { ok: false, status },
          },
    );
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient,
      chapterId: "ch-1",
    });
    return renderHook(() => useEventCardEvent("evt-1"), { wrapper });
  }

  test("reads the live event", async () => {
    const { result } = render(null);
    await waitFor(() => expect(result.current.data).toEqual(MOVED));
  });

  test("resolves a 404 to null rather than failing", async () => {
    const { result } = render(404);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  test("still fails on an error a retry may clear", async () => {
    const { result } = render(503);
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("eventCardLiveReadId (#3766)", () => {
  const end = new Date(CARD.end_time).getTime();

  const start = new Date(CARD.start_time).getTime();

  test("reads the event of a card within a week of its times", () => {
    expect(eventCardLiveReadId(CARD, at("2026-11-15T00:00:00Z"))).toBe("evt-1");
    expect(
      eventCardLiveReadId(CARD, new Date(start - EVENT_CARD_LIVE_READ_MS)),
    ).toBe("evt-1");
    expect(
      eventCardLiveReadId(CARD, new Date(end + EVENT_CARD_LIVE_READ_MS)),
    ).toBe("evt-1");
  });

  test("reads nothing for a card more than a week out", () => {
    expect(
      eventCardLiveReadId(CARD, new Date(start - EVENT_CARD_LIVE_READ_MS - 1)),
    ).toBe("");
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
