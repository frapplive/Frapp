import { describe, expect, it } from "vitest";
import {
  meetingSectionsAccess,
  meetingSectionsAfter,
} from "./meeting-sections-settings";

describe("Meetings' sections in the minutes (3F8, #7450)", () => {
  it("keeps the template's order when a section flips", () => {
    const shown = new Set(["tldr", "decisions"] as never[]);
    const after = meetingSectionsAfter(shown, "summary" as never, true);
    expect(after).toEqual(expect.arrayContaining(["tldr", "decisions"]));
    expect(after.indexOf("tldr" as never)).toBeLessThan(
      after.indexOf("decisions" as never),
    );
    expect(
      meetingSectionsAfter(shown, "decisions" as never, false),
    ).not.toContain("decisions");
  });

  it("reads with members:view and chapter-config:view, switches with manage", () => {
    expect(
      meetingSectionsAccess(["members:view", "chapter-config:view"]),
    ).toEqual({ reads: true, manages: false });
    expect(meetingSectionsAccess(["*"])).toEqual({
      reads: true,
      manages: true,
    });
    expect(meetingSectionsAccess(["chapter-config:view"]).reads).toBe(false);
  });
});
