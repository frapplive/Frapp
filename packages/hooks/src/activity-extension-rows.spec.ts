import { describe, expect, it } from "vitest";
import { extensionDueWords } from "./activity-rows";

describe("extensionDueWords (#6096)", () => {
  it("names a time when one was asked for", () => {
    expect(
      extensionDueWords(
        { to_due_date: "2026-11-27", to_due_at: "2026-11-27T22:00:00Z" },
        new Date("2026-11-26T12:00:00Z"),
      ),
    ).toMatch(/^tomorrow at \d/);
  });
});
