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
  counts_study_hours: false,
} as EventType;
const chapter = {
  id: "t2",
  name: "Chapter meeting",
  point_value: 0,
  is_mandatory: true,
  counts_study_hours: false,
} as EventType;

describe("event types in Settings (3F8, #7450)", () => {
  it("asks for a name and whole points", () => {
    expect(
      eventTypeDraftUnmet(
        { name: "  ", points: "1", required: false, study: false },
        null,
        [],
      ),
    ).toBe("Name needed");
    expect(
      eventTypeDraftUnmet(
        { name: "Philanthropy", points: "1.5", required: false, study: false },
        null,
        [],
      ),
    ).toBe("Points must be a whole number of 0 or more.");
  });

  it("refuses a name another type has, case-folded, but not the type's own", () => {
    expect(
      eventTypeDraftUnmet(
        { name: "social", points: "0", required: false, study: false },
        null,
        [social],
      ),
    ).toBe(EVENT_TYPES_WORDS.nameTaken);
    expect(
      eventTypeDraftUnmet(
        { name: "Social", points: "6", required: false, study: false },
        social,
        [social, chapter],
      ),
    ).toBeNull();
  });

  it("holds an edit that changes nothing", () => {
    expect(
      eventTypeDraftUnmet(
        { name: " Social ", points: "5", required: false, study: false },
        social,
        [social],
      ),
    ).toBe(EVENT_TYPES_WORDS.unchanged);
  });

  it("saves a type whose only change is whether it counts as study hours", () => {
    const draft = { name: "Social", points: "5", required: false };
    expect(
      eventTypeDraftUnmet({ ...draft, study: true }, social, [social]),
    ).toBeNull();
    const counting = { ...social, counts_study_hours: true } as EventType;
    expect(
      eventTypeDraftUnmet({ ...draft, study: false }, counting, [counting]),
    ).toBeNull();
    expect(
      eventTypeDraftUnmet({ ...draft, study: true }, counting, [counting]),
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
