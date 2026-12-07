import { afterEach, describe, expect, it } from "vitest";
import {
  PENDING_CHECK_IN_MS,
  clearPendingCheckIn,
  peekPendingCheckIn,
  rememberPendingCheckIn,
} from "./pending-check-in";

describe("pending check-in (#4767)", () => {
  afterEach(() => {
    clearPendingCheckIn();
  });

  it("keeps a check-in scanned while signed out until the screen opens", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok" }, 1_000);

    // Peeking leaves it in place: a gate may render more than once.
    expect(peekPendingCheckIn(2_000)).toEqual({
      eventId: "event-1",
      token: "tok",
    });
    expect(peekPendingCheckIn(2_000)).toEqual({
      eventId: "event-1",
      token: "tok",
    });

    clearPendingCheckIn();
    expect(peekPendingCheckIn(2_000)).toBeNull();
  });

  it("drops one older than the window, so a later sign-in lands on home", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "tok" }, 0);

    expect(peekPendingCheckIn(PENDING_CHECK_IN_MS)).not.toBeNull();
    expect(peekPendingCheckIn(PENDING_CHECK_IN_MS + 1)).toBeNull();
    expect(peekPendingCheckIn(0)).toBeNull();
  });

  it("keeps only the newest scan", () => {
    rememberPendingCheckIn({ eventId: "event-1", token: "a" }, 0);
    rememberPendingCheckIn({ eventId: "event-2", token: "b" }, 10);

    expect(peekPendingCheckIn(20)).toEqual({ eventId: "event-2", token: "b" });
  });
});
