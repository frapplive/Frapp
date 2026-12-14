import { describe, expect, it } from "vitest";
import { eventMenuGrantsOf, eventMenuKeys } from "./event-menu";

describe("eventMenuKeys (#7897)", () => {
  it("gives a member only Copy link", () => {
    expect(eventMenuKeys(eventMenuGrantsOf(["members:view"]))).toEqual([
      "copyLink",
    ]);
  });

  it("gives a chair who may make events Duplicate, but no Edit or Delete", () => {
    expect(
      eventMenuKeys(eventMenuGrantsOf(["members:view", "events:create"])),
    ).toEqual(["duplicate", "copyLink"]);
  });

  it("gives an exec every row, Delete last, and drops Edit where the page draws it", () => {
    const exec = eventMenuGrantsOf(["*"]);
    expect(eventMenuKeys(exec)).toEqual([
      "edit",
      "duplicate",
      "copyLink",
      "delete",
    ]);
    expect(eventMenuKeys(exec, { withEdit: false })).toEqual([
      "duplicate",
      "copyLink",
      "delete",
    ]);
  });

  it("needs members:view beside each grant, as the controller does", () => {
    expect(eventMenuKeys(eventMenuGrantsOf(["events:delete"]))).toEqual([
      "copyLink",
    ]);
  });
});
