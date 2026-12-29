import { describe, expect, it } from "vitest";
import {
  councilCheckInTarget,
  councilCheckInUntil,
  councilCheckInUrl,
  councilEventNeed,
  councilScreenKey,
  councilScreenUrl,
  councilSemesterStart,
  isCouncilCheckInOpen,
} from "./council-events";

describe("councilEventNeed", () => {
  it("drops what another kind left behind", () => {
    expect(
      councilEventNeed({
        need_kind: "number",
        need_value: 8,
        need_roles: ["President"],
      }),
    ).toEqual({ need_kind: "number", need_value: 8, need_roles: [] });
    expect(
      councilEventNeed({
        need_kind: "anyone",
        need_value: 8,
        need_roles: ["President"],
      }),
    ).toEqual({ need_kind: "anyone", need_value: null, need_roles: [] });
  });

  it("tidies roles and keeps each once", () => {
    expect(
      councilEventNeed({
        need_kind: "roles",
        need_value: null,
        need_roles: [" Risk  manager", "risk manager", "", "President"],
      })?.need_roles,
    ).toEqual(["Risk manager", "President"]);
  });

  it.each([
    ["number", null],
    ["number", 0],
    ["number", 501],
    ["percent", 101],
    ["percent", 2.5],
    ["roles", null],
  ] as const)("refuses %s with %s", (need_kind, need_value) => {
    expect(councilEventNeed({ need_kind, need_value, need_roles: [] })).toBe(
      null,
    );
  });
});

describe("check-in", () => {
  const now = new Date("2027-02-02T00:30:00Z");

  it("opened early, stays open past the event's end", () => {
    const until = councilCheckInUntil("2027-02-02T02:00:00Z", now);
    expect(until).toBe("2027-02-02T05:00:00.000Z");
    expect(isCouncilCheckInOpen({ check_in_until: until }, now)).toBe(true);
  });

  it("opened after the end, stays open from then", () => {
    expect(councilCheckInUntil("2027-02-01T02:00:00Z", now)).toBe(
      "2027-02-02T03:30:00.000Z",
    );
  });

  it("is closed before it opens and once its time is past", () => {
    expect(isCouncilCheckInOpen({ check_in_until: null }, now)).toBe(false);
    expect(
      isCouncilCheckInOpen({ check_in_until: now.toISOString() }, now),
    ).toBe(false);
  });
});

it("a semester starts in January or August", () => {
  expect(councilSemesterStart(new Date("2027-07-31T12:00:00Z"))).toBe(
    "2027-01-01T00:00:00.000Z",
  );
  expect(councilSemesterStart(new Date("2027-08-01T12:00:00Z"))).toBe(
    "2027-08-01T00:00:00.000Z",
  );
});

describe("links", () => {
  it("a scanned link names the council's event and its code", () => {
    const url = new URL(
      councilCheckInUrl("https://app.frapp.live/", "event-1", "a_b-c"),
    );
    expect(url.pathname).toBe("/check-in");
    expect(
      councilCheckInTarget(
        url.searchParams.get("council"),
        url.searchParams.get("t"),
      ),
    ).toEqual({ eventId: "event-1", token: "a_b-c" });
    // A chapter's own check-in link stays a chapter's.
    expect(url.searchParams.get("event")).toBe(null);
  });

  it("the slide's link is off the path the app opens, and holds its key", () => {
    const url = councilScreenUrl("https://app.frapp.live", "key");
    expect(url).toBe("https://app.frapp.live/event-code/key");
    expect(councilScreenKey(url)).toBe("key");
    expect(councilScreenKey("https://app.frapp.live/check-in")).toBeNull();
  });
});
