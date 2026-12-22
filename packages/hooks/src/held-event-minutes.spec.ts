import { describe, expect, it } from "vitest";
import { MEETING_LIST_LIMIT } from "@repo/validation";
import { heldEventMinutes, type MeetingSummary } from "./use-meetings";

const row = (id: string, event_id: string | null) =>
  ({ id, event_id }) as MeetingSummary;

/** What the Minutes list already here says about one event (#7607). */
describe("heldEventMinutes", () => {
  it("gives the event's own minutes, in the list's order", () => {
    const list = [row("m1", "e1"), row("m2", "e2"), row("m3", "e1")];
    expect(heldEventMinutes(list, "e1")?.map(({ id }) => id)).toEqual([
      "m1",
      "m3",
    ]);
  });

  it("says there are none when the whole list has none", () => {
    expect(heldEventMinutes([row("m2", "e2")], "e1")).toEqual([]);
  });

  it("says nothing before the list is read", () => {
    expect(heldEventMinutes(undefined, "e1")).toBeUndefined();
  });

  it("says nothing when the list is full, so older minutes may be missing", () => {
    const full = Array.from({ length: MEETING_LIST_LIMIT }, (_, index) =>
      row(`m${index}`, "e2"),
    );
    expect(heldEventMinutes(full, "e1")).toBeUndefined();
    expect(heldEventMinutes([...full, row("mine", "e1")], "e1")).toHaveLength(
      1,
    );
  });
});
