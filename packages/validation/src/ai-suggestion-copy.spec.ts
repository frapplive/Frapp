import { describe, expect, it } from "vitest";
import {
  SUGGESTION_KIND_COPY,
  actionItemEventOf,
  eventNameFrom,
} from "./ai-suggestion-copy";
import { hoverWordFailure } from "./hover-words";
import { SIMILAR_TASK_COPY } from "./similar-task";

describe("eventNameFrom (#8159)", () => {
  it("takes the ask off a line that asks for an event", () => {
    expect(eventNameFrom("Create the event for the rush postering night")).toBe(
      "Rush postering night",
    );
    expect(eventNameFrom("Plan the formal")).toBe("Formal");
    expect(eventNameFrom("Set up a study night.")).toBe("Study night");
    expect(eventNameFrom("Make an event for alumni brunch")).toBe(
      "Alumni brunch",
    );
  });
  it("keeps a line that is already a name", () => {
    expect(eventNameFrom("Rush postering night")).toBe("Rush postering night");
    expect(eventNameFrom("Create")).toBe("Create");
  });
});

describe("the card's hover words keep the rule", () => {
  it.each([
    SIMILAR_TASK_COPY.possibleMatch,
    SUGGESTION_KIND_COPY.eventNotAllowed,
    SUGGESTION_KIND_COPY.suggestedDay,
  ])("%s", (word) => {
    expect(hoverWordFailure(word)).toBeNull();
  });
});

describe("actionItemEventOf (#8159)", () => {
  it("reads the drafter's Create event: line, with its day", () => {
    expect(
      actionItemEventOf("Create event: Rush postering night", "2026-12-12"),
    ).toEqual({ name: "Rush postering night", date: "2026-12-12" });
    expect(actionItemEventOf("create event:  formal.", null)).toEqual({
      name: "Formal",
      date: null,
    });
  });
  it("is null for any other line", () => {
    expect(
      actionItemEventOf("Create the event for the rush postering night", null),
    ).toBeNull();
    expect(actionItemEventOf("Create event:", null)).toBeNull();
    expect(actionItemEventOf("Book the hall", "2026-12-12")).toBeNull();
  });
});
