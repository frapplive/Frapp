import { describe, expect, it } from "vitest";
import {
  deviceKind,
  devicesByDay,
  hasOtherDevices,
  type SignedInDevice,
} from "./signed-in-devices";

describe("devicesByDay (#6564)", () => {
  const now = new Date(2026, 11, 16, 15, 0);
  const device = (
    session_id: string,
    last_seen_at: string | null,
    current = false,
  ): SignedInDevice => ({
    session_id,
    app: "mobile",
    platform: "ios",
    label: "iPhone 13",
    current,
    signed_in_at: null,
    last_seen_at,
  });
  const at = (...when: [number, number, number, number]) =>
    new Date(...when).toISOString();

  it("puts this one apart, and the others under the day each was used", () => {
    const { here, days } = devicesByDay(
      [
        device("here", at(2026, 11, 16, 15), true),
        device("a", at(2026, 11, 16, 9)),
        device("b", at(2026, 11, 16, 0)),
        device("c", at(2026, 10, 2, 12)),
        device("d", at(2025, 10, 2, 12)),
        device("e", null),
        device("f", "nope"),
      ],
      now,
    );
    expect(here?.session_id).toBe("here");
    expect(
      days.map((day) => [
        day.title,
        ...day.devices.map((each) => each.session_id),
      ]),
    ).toEqual([
      ["Today", "a", "b"],
      ["November 2", "c"],
      // Its year only when it isn't this one.
      ["November 2, 2025", "d"],
      ["Signed in", "e", "f"],
    ]);
  });

  it("has no day for no others", () => {
    expect(devicesByDay([], now)).toEqual({ here: null, days: [] });
  });
});

describe("a device's kind (#6564)", () => {
  it("draws the phone app as a phone, the desktop app as a computer, the web as a browser", () => {
    expect(deviceKind({ app: "mobile", platform: "ios" })).toBe("phone");
    expect(deviceKind({ app: "desktop", platform: "mac" })).toBe("desktop");
    expect(deviceKind({ app: "web", platform: null })).toBe("browser");
  });

  it("goes by the platform when the app is unknown, else a browser", () => {
    expect(deviceKind({ app: null, platform: "android" })).toBe("phone");
    expect(deviceKind({ app: null, platform: "windows" })).toBe("desktop");
    expect(deviceKind({ app: null, platform: null })).toBe("browser");
  });

  it("has others to sign out only when a device isn't this one", () => {
    expect(hasOtherDevices(undefined)).toBe(false);
    expect(hasOtherDevices([{ current: true }])).toBe(false);
    expect(hasOtherDevices([{ current: true }, { current: false }])).toBe(true);
  });
});
