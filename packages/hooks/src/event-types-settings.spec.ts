import { describe, expect, it } from "vitest";
import {
  EVENT_TYPES_WORDS,
  canManageEventTypes,
  eventTypeDraftUnmet,
} from "./event-types-settings";
import type { EventType } from "./use-event-types";

const social = {
  id: "t1",
  name: "Social",
  point_value: 5,
  is_mandatory: false,
} as EventType;
const chapter = {
  id: "t2",
  name: "Chapter meeting",
  point_value: 0,
  is_mandatory: true,
} as EventType;

describe("event types in Settings (3F8, #7450)", () => {
  it("asks for a name and whole points", () => {
    expect(
      eventTypeDraftUnmet(
        { name: "  ", points: "1", required: false },
        null,
        [],
      ),
    ).toBe("Give the type a name.");
    expect(
      eventTypeDraftUnmet(
        { name: "Philanthropy", points: "1.5", required: false },
        null,
        [],
      ),
    ).toBe("Points must be a whole number of 0 or more.");
  });

  it("refuses a name another type has, case-folded, but not the type's own", () => {
    expect(
      eventTypeDraftUnmet(
        { name: "social", points: "0", required: false },
        null,
        [social],
      ),
    ).toBe(EVENT_TYPES_WORDS.nameTaken);
    expect(
      eventTypeDraftUnmet(
        { name: "Social", points: "6", required: false },
        social,
        [social, chapter],
      ),
    ).toBeNull();
  });

  it("holds an edit that changes nothing", () => {
    expect(
      eventTypeDraftUnmet(
        { name: " Social ", points: "5", required: false },
        social,
        [social],
      ),
    ).toBe(EVENT_TYPES_WORDS.unchanged);
  });

  it("lets events:update change them, as the routes do", () => {
    expect(canManageEventTypes(["events:update"])).toBe(true);
    expect(canManageEventTypes(["*"])).toBe(true);
    expect(canManageEventTypes(["events:view"])).toBe(false);
    expect(canManageEventTypes(undefined)).toBe(false);
  });

  it("says what a type sets", () => {
    expect(EVENT_TYPES_WORDS.describe(chapter)).toBe("No points · Required");
    expect(EVENT_TYPES_WORDS.count(1)).toBe("1 type");
  });
});
