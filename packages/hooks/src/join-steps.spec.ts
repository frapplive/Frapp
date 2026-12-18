import { dayDividerLabel } from "@repo/chat-core/grouping";
import { describe, expect, it } from "vitest";
import {
  askForLinkHref,
  finishesOnboarding,
  isNameOnlyVisit,
  joinFirstName,
  joinStepsFor,
  movedInArrivals,
  nextJoinStep,
  placeMovedIn,
  arrivalDays,
} from "./join-steps";

describe("joinStepsFor", () => {
  it("asks about notifications on the phone only", () => {
    expect(joinStepsFor({ platform: "phone", frontDoorPending: true })).toEqual(
      ["invite", "your-room", "notifications", "front-door", "chapter"],
    );
    expect(joinStepsFor({ platform: "web", frontDoorPending: true })).toEqual([
      "invite",
      "your-room",
      "front-door",
      "chapter",
    ]);
  });

  it("skips the front door once it has been walked through", () => {
    const steps = joinStepsFor({ platform: "web", frontDoorPending: false });
    expect(steps).not.toContain("front-door");
    expect(nextJoinStep(steps, "your-room")).toBe("chapter");
  });
});

describe("a name-only visit (#8209)", () => {
  it("is Your room alone, and finishes nothing", () => {
    const steps = joinStepsFor({
      platform: "phone",
      frontDoorPending: true,
      nameOnly: true,
    });
    expect(steps).toEqual(["your-room", "chapter"]);
    expect(finishesOnboarding(steps, "your-room")).toBe(false);
  });

  it("is read from `/welcome?only=name`", () => {
    expect(isNameOnlyVisit("name")).toBe(true);
    expect(isNameOnlyVisit(["name"])).toBe(true);
    expect(isNameOnlyVisit(null)).toBe(false);
    expect(isNameOnlyVisit("all")).toBe(false);
  });
});

describe("finishesOnboarding", () => {
  it("finishes on the last question: Notifications on the phone, Your room on the web", () => {
    const phone = joinStepsFor({ platform: "phone", frontDoorPending: true });
    expect(finishesOnboarding(phone, "your-room")).toBe(false);
    expect(finishesOnboarding(phone, "notifications")).toBe(true);
    expect(finishesOnboarding(phone, "front-door")).toBe(false);
    const web = joinStepsFor({ platform: "web", frontDoorPending: true });
    expect(finishesOnboarding(web, "your-room")).toBe(true);
    expect(finishesOnboarding(web, "invite")).toBe(false);
  });
});

describe("nextJoinStep", () => {
  it("walks in order and lands in the chapter", () => {
    const steps = joinStepsFor({ platform: "phone", frontDoorPending: true });
    expect(nextJoinStep(steps, "invite")).toBe("your-room");
    expect(nextJoinStep(steps, "notifications")).toBe("front-door");
    expect(nextJoinStep(steps, "chapter")).toBe("chapter");
  });
});

describe("joinFirstName", () => {
  it("takes the first word, or nothing", () => {
    expect(joinFirstName("Jordan Reyes")).toBe("Jordan");
    expect(joinFirstName("  ")).toBeNull();
    expect(joinFirstName(null)).toBeNull();
  });
});

describe("askForLinkHref", () => {
  it("opens Messages with the ask typed", () => {
    expect(askForLinkHref("Can you send me a new Northfield link?")).toBe(
      "sms:?&body=Can%20you%20send%20me%20a%20new%20Northfield%20link%3F",
    );
  });
});

describe("movedInArrivals", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  it("keeps the last two weeks' members, oldest first, with a name", () => {
    expect(
      movedInArrivals(
        [
          {
            id: "a",
            display_name: "Jordan Reyes",
            joined_at: "2026-11-30T10:00:00Z",
          },
          {
            id: "b",
            display_name: "Dev Shah",
            joined_at: "2026-11-20T10:00:00Z",
          },
          {
            id: "c",
            display_name: "Old Hand",
            joined_at: "2026-09-01T10:00:00Z",
          },
          { id: "d", display_name: null, joined_at: "2026-11-29T10:00:00Z" },
          { id: "e", display_name: "Later", joined_at: "2026-12-30T10:00:00Z" },
        ],
        { now },
      ).map((arrival) => arrival.id),
    ).toEqual(["b", "a"]);
  });
});

describe("placeMovedIn", () => {
  const jordan = {
    id: "a",
    name: "Jordan Reyes",
    at: "2026-11-30T10:00:00Z",
    photo: null,
  };
  it("sits before the first message after the move, or at the end", () => {
    const rows = ["2026-11-30T09:00:00Z", "2026-11-30T11:00:00Z"];
    expect(placeMovedIn(rows, [jordan]).get(1)).toEqual([jordan]);
    expect(placeMovedIn(["2026-11-30T09:00:00Z"], [jordan]).get(1)).toEqual([
      jordan,
    ]);
    expect(placeMovedIn([], [jordan]).get(0)).toEqual([jordan]);
  });

  it("leaves out a tile older than the loaded page while older history may hold it", () => {
    const rows = ["2026-11-30T11:00:00Z"];
    expect(placeMovedIn(rows, [jordan], { hasOlder: true }).size).toBe(0);
    expect(placeMovedIn(rows, [jordan], { hasOlder: false }).get(0)).toEqual([
      jordan,
    ]);
  });
});

/**
 * Where a tile sits among the day lines (review of #6560): under its own
 * day, never under the next message's. Noon, so the viewer's local day is
 * the date written, in any zone.
 */
describe("a tile's day", () => {
  const at = (day: string, hour = "12") => `2026-12-${day}T${hour}:00:00Z`;
  const jordan = (when: string) => ({
    id: "m-jordan",
    name: "Jordan Reyes",
    at: when,
    photo: null,
  });

  it("moved in on the day above: no line of its own, and the next day keeps its line", () => {
    expect(arrivalDays([jordan(at("01", "18"))], at("01"), at("02"))).toEqual({
      tiles: [{ arrival: jordan(at("01", "18")), dayLine: null }],
      rowDayDrawn: false,
    });
  });

  it("moved in on a day nobody wrote: its own line, and the next day keeps its line", () => {
    expect(arrivalDays([jordan(at("02"))], at("01"), at("03"))).toEqual({
      tiles: [
        { arrival: jordan(at("02")), dayLine: dayDividerLabel(at("02")) },
      ],
      rowDayDrawn: false,
    });
  });

  it("moved in on the next message's day: the tile carries the line, drawn once", () => {
    expect(arrivalDays([jordan(at("02", "09"))], at("01"), at("02"))).toEqual({
      tiles: [
        { arrival: jordan(at("02", "09")), dayLine: dayDividerLabel(at("02")) },
      ],
      rowDayDrawn: true,
    });
  });

  it("at the top of the history, or after the last message", () => {
    expect(
      arrivalDays([jordan(at("01"))], undefined, at("01")).rowDayDrawn,
    ).toBe(true);
    expect(arrivalDays([jordan(at("01", "18"))], at("01"), undefined)).toEqual({
      tiles: [{ arrival: jordan(at("01", "18")), dayLine: null }],
      rowDayDrawn: false,
    });
  });
});
