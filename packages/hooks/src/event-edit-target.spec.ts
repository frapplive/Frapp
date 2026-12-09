import { describe, expect, it } from "vitest";
import { editableEventOf } from "./event-edit-target";

describe("editableEventOf", () => {
  it("reads what Edit compares, and leaves out what the form has no field for", () => {
    const event = editableEventOf({
      id: "e1",
      name: "Chapter",
      start_time: "2026-12-13T02:45:00.000Z",
      end_time: "2026-12-13T04:00:00.000Z",
      parent_event_id: "e0",
      recurrence_rule: null,
      location: "Alumni Hall",
      point_value: 10,
      is_mandatory: true,
      others_invited: true,
      check_in_zone: [{ lat: 1, lng: 2 }],
      notes: "Bring the slides",
    });
    expect(event).toMatchObject({
      id: "e1",
      parent_event_id: "e0",
      location: "Alumni Hall",
      point_value: 10,
      attendance: { is_mandatory: true },
    });
    expect(event).not.toHaveProperty("check_in_zone");
    expect(event).not.toHaveProperty("notes");
  });

  it("is null for anything that isn't an event", () => {
    expect(editableEventOf(undefined)).toBeNull();
    expect(editableEventOf({ id: "e1" })).toBeNull();
  });
});
