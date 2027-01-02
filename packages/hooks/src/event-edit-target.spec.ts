/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  editableEventOf,
  eventEditOpensFor,
  useEventEditTarget,
} from "./event-edit-target";

const event = vi.hoisted(() => ({ read: {} as Record<string, unknown> }));
vi.mock("./use-events", () => ({
  useEvent: () => event.read,
  useEvents: () => ({ data: [], isLoading: false }),
}));

describe("useEventEditTarget", () => {
  const LAST_READ = {
    id: "e1",
    name: "Chapter",
    start_time: "2026-12-13T02:45:00.000Z",
    end_time: "2026-12-13T04:00:00.000Z",
  };
  const after = (statusCode: number) => {
    event.read = { data: LAST_READ, isError: true, error: { statusCode } };
    return renderHook(() => useEventEditTarget("e1")).result.current;
  };

  it("has nothing to edit once the event is gone, whatever was read before", () => {
    expect(after(404)).toMatchObject({ gone: true, target: null });
    expect(after(500)).toMatchObject({
      gone: false,
      failed: false,
      target: { event: { id: "e1" } },
    });
  });
});

describe("editableEventOf", () => {
  it("reads what Edit compares, check-in included (#7897), and leaves out the agenda, which the form has no field for", () => {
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
      check_in_opens_minutes: 30,
      check_in_zone_name: "Hall",
      shows_in_channel_id: "c1",
      notes: "Bring the slides",
      agenda: "Budget",
    });
    expect(event).toMatchObject({
      id: "e1",
      parent_event_id: "e0",
      location: "Alumni Hall",
      point_value: 10,
      attendance: { is_mandatory: true },
    });
    // More options edits check-in now, so Edit opens on what is stored.
    expect(event).toMatchObject({
      check_in_zone: [{ lat: 1, lng: 2 }],
      check_in_opens_minutes: 30,
      check_in_zone_name: "Hall",
      shows_in_channel_id: "c1",
    });
    // A drafted change can add to them.
    expect(event).toHaveProperty("notes", "Bring the slides");
    expect(event).not.toHaveProperty("agenda");
  });

  it("is null for anything that isn't an event", () => {
    expect(editableEventOf(undefined)).toBeNull();
    expect(editableEventOf({ id: "e1" })).toBeNull();
  });
});

// Paul, 2026-12-16: whoever made an event opens its Edit too.
describe("eventEditOpensFor", () => {
  const member = ["members:view", "events:create"];

  it("opens for an events:update holder before the event is read", () => {
    expect(
      eventEditOpensFor({
        permissions: ["members:view", "events:update"],
        viewerId: null,
        event: undefined,
        eventFailed: false,
      }),
    ).toBe(true);
  });

  it("waits on the grants, then on the event, for anyone else", () => {
    const read = { viewerId: "me", event: undefined, eventFailed: false };
    expect(eventEditOpensFor({ ...read, permissions: undefined })).toBe(
      undefined,
    );
    expect(eventEditOpensFor({ ...read, permissions: member })).toBe(undefined);
  });

  it("opens for whoever made it, and no one else", () => {
    const base = { permissions: member, viewerId: "me", eventFailed: false };
    expect(eventEditOpensFor({ ...base, event: { created_by: "me" } })).toBe(
      true,
    );
    expect(eventEditOpensFor({ ...base, event: { created_by: "dana" } })).toBe(
      false,
    );
    expect(eventEditOpensFor({ ...base, event: { created_by: null } })).toBe(
      false,
    );
  });

  it("waits for the viewer's id rather than turning the maker away", () => {
    expect(
      eventEditOpensFor({
        permissions: member,
        viewerId: null,
        event: { created_by: "me" },
        eventFailed: false,
      }),
    ).toBe(undefined);
  });

  it("says no when the event can't be read", () => {
    expect(
      eventEditOpensFor({
        permissions: member,
        viewerId: "me",
        event: undefined,
        eventFailed: true,
      }),
    ).toBe(false);
  });
});
