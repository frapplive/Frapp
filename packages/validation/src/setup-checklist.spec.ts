import { describe, expect, it } from "vitest";
import {
  isNewChapter,
  isOptionalSetupLine,
  SETUP_CHECKLIST_DAYS,
  SETUP_LINE_KEYS,
  setupLinesFor,
} from "./setup-checklist";

describe("setupLinesFor (#6563)", () => {
  it("gives the founder every line", () => {
    expect(setupLinesFor(["*"], {})).toEqual([
      "members",
      "roles",
      "event",
      "document",
    ]);
  });

  it("gives a plain member none, though everyone can create events", () => {
    expect(setupLinesFor(["members:view", "events:create"], {})).toEqual([]);
  });

  it("has no line for whoever only manages study hours (#8758)", () => {
    expect(setupLinesFor(["members:view", "geofences:manage"], {})).toEqual([]);
  });

  it("leaves out a line whose module is off", () => {
    expect(setupLinesFor(["*"], { documents: false })).toEqual([
      "members",
      "roles",
      "event",
    ]);
  });

  it("gives a council its own lines and none of a chapter's (#8757)", () => {
    const ifc = { kind: "council", recruitmentModel: "open_bidding" } as const;
    expect(setupLinesFor(["*"], {}, ifc)).toEqual([
      "council-chapters",
      "council-officers",
      "council-season",
      "council-form",
      "council-school",
    ]);
    expect(setupLinesFor(["members:invite"], {}, ifc)).toEqual([
      "council-officers",
    ]);
  });

  it.each(["none", null, undefined] as const)(
    "asks a council whose recruitment is %s for no season or form",
    (recruitmentModel) => {
      expect(
        setupLinesFor(["*"], {}, { kind: "council", recruitmentModel }),
      ).toEqual(["council-chapters", "council-officers", "council-school"]);
    },
  );

  it("is finished without a school address, and nothing else", () => {
    expect(SETUP_LINE_KEYS.filter(isOptionalSetupLine)).toEqual([
      "council-school",
    ]);
  });
});

describe("isNewChapter", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

  it("holds for the first 60 days", () => {
    expect(isNewChapter(daysAgo(SETUP_CHECKLIST_DAYS - 1), now)).toBe(true);
    expect(isNewChapter(daysAgo(SETUP_CHECKLIST_DAYS), now)).toBe(false);
  });

  it("is false for a date it can't read", () => {
    expect(isNewChapter("", now)).toBe(false);
  });
});
