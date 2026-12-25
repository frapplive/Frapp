import { describe, expect, it } from "vitest";
import { seriesRuleOf } from "@repo/validation";
import { editableEventOf } from "./event-edit-target";
import { eventHeadSave, eventWithSaved } from "./event-head-edit";

const stored = {
  id: "e1",
  name: "Chapter",
  start_time: "2030-12-13T02:45:00.000Z",
  end_time: "2030-12-13T04:00:00.000Z",
  parent_event_id: null,
  recurrence_rule: null,
  location: "Alumni Hall",
  description: "Bring dues.",
  point_value: 10,
  is_mandatory: true,
  others_invited: true,
};

const now = new Date("2030-12-01T12:00:00.000Z");

function targetOf(row: Record<string, unknown>) {
  const event = editableEventOf(row)!;
  return {
    event,
    seriesRule: seriesRuleOf(event, null),
    parent: null,
    seriesStarts: [],
  };
}

describe("eventHeadSave (Paul, 2026-12-16: edits happen in place)", () => {
  it("sends only the name a rename changed, on this event alone", () => {
    const { outcome } = eventHeadSave(
      targetOf(stored),
      (draft) => ({ ...draft, name: "Chapter meeting" }),
      now,
    );
    expect(outcome).toEqual({
      kind: "save",
      scope: "instance",
      patch: { name: "Chapter meeting" },
    });
  });

  it("sends only where, or only the details, when that is what changed", () => {
    expect(
      eventHeadSave(
        targetOf(stored),
        (draft) => ({ ...draft, location: "Library" }),
        now,
      ).outcome,
    ).toMatchObject({ kind: "save", patch: { location: "Library" } });
    expect(
      eventHeadSave(
        targetOf(stored),
        (draft) => ({ ...draft, description: "" }),
        now,
      ).outcome,
    ).toMatchObject({ kind: "save", patch: { description: "" } });
  });

  it("refuses an empty name as Edit's form does, under the name", () => {
    const { outcome } = eventHeadSave(
      targetOf(stored),
      (draft) => ({ ...draft, name: "  " }),
      now,
    );
    expect(outcome).toMatchObject({ kind: "refused", field: "name" });
  });

  it("sends nothing when nothing changed", () => {
    expect(
      eventHeadSave(targetOf(stored), (draft) => draft, now).outcome,
    ).toEqual({ kind: "unchanged" });
  });

  it("asks which events first on a repeating meeting, as Edit asks", () => {
    const { outcome } = eventHeadSave(
      targetOf({
        ...stored,
        recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=10;TZID=UTC",
      }),
      (draft) => ({ ...draft, name: "Weekly chapter" }),
      now,
    );
    // Only the name: a rename never re-sends the series' rule.
    expect(outcome).toEqual({
      kind: "save",
      scope: "ask",
      patch: { name: "Weekly chapter" },
    });
  });
});

describe("eventWithSaved", () => {
  it("lays what the page draws over the event, leaving the rest", () => {
    const event = { id: "e1", name: "Chapter", location: "Hall", extra: 1 };
    expect(
      eventWithSaved(event, {
        name: "Chapter meeting",
        location: undefined,
        point_value: 5,
      }),
    ).toEqual({
      id: "e1",
      name: "Chapter meeting",
      location: "Hall",
      extra: 1,
    });
  });

  it("draws a moved time and a cleared last day at once", () => {
    expect(
      eventWithSaved(
        { start_time: "a", end_time: "b", end_date: "2030-12-14" },
        { start_time: "c", end_time: "d", end_date: null },
      ),
    ).toEqual({ start_time: "c", end_time: "d", end_date: null });
  });
});
