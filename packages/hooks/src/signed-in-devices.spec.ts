import { describe, expect, it } from "vitest";
import {
  DEVICES_PAGE_WORDS,
  deviceKind,
  deviceLine,
  hasOtherDevices,
  lastUsedLine,
} from "./signed-in-devices";

describe("lastUsedLine (#6564)", () => {
  const now = new Date(2026, 11, 16, 15, 0);

  it("says today for a device used today", () => {
    expect(
      lastUsedLine(
        { last_seen_at: new Date(2026, 11, 16, 9).toISOString() },
        now,
      ),
    ).toBe("Used today");
  });

  it("names the day otherwise, with the year only when it differs", () => {
    expect(
      lastUsedLine(
        { last_seen_at: new Date(2026, 10, 2, 12).toISOString() },
        now,
      ),
    ).toBe("Last used November 2");
    expect(
      lastUsedLine(
        { last_seen_at: new Date(2025, 10, 2, 12).toISOString() },
        now,
      ),
    ).toBe("Last used November 2, 2025");
  });

  it("falls back when nothing says", () => {
    expect(lastUsedLine({ last_seen_at: null }, now)).toBe("Signed in");
    expect(lastUsedLine({ last_seen_at: "nope" }, now)).toBe("Signed in");
  });
});

describe("a device's kind and line (#6564)", () => {
  const now = new Date(2026, 11, 16, 15, 0);
  const device = {
    app: "mobile" as const,
    platform: "ios",
    current: false,
    last_seen_at: new Date(2026, 10, 2, 12).toISOString(),
  };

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

  it("says This phone for the one in your hand, and when the others were used", () => {
    expect(deviceLine({ ...device, current: true }, now)).toBe("This phone");
    expect(
      deviceLine({ ...device, app: "web", platform: null, current: true }, now),
    ).toBe("This browser");
    expect(deviceLine(device, now)).toBe("Last used November 2");
  });

  it("counts the room's devices in words", () => {
    expect(DEVICES_PAGE_WORDS.openOn(1)).toBe("Your room is open on 1 device");
    expect(DEVICES_PAGE_WORDS.openOn(4)).toBe("Your room is open on 4 devices");
  });

  it("has others to sign out only when a device isn't this one", () => {
    expect(hasOtherDevices(undefined)).toBe(false);
    expect(hasOtherDevices([{ current: true }])).toBe(false);
    expect(hasOtherDevices([{ current: true }, { current: false }])).toBe(true);
  });
});
