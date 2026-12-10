import { describe, expect, it } from "vitest";
import {
  chapterIntelligenceAccess,
  chapterIntelligenceRows,
} from "./chapter-intelligence-settings";

describe("Chapter › Frapp Intelligence's switches (3F9, #7451)", () => {
  it("draws today's four in order, Include channel messages nested", () => {
    const rows = chapterIntelligenceRows({ ask: true, chat_source: true });
    expect(rows.map((row) => row.label)).toEqual([
      "Minutes from notes",
      "Questions and requests",
      "Include channel messages",
      "Nudges on Activity",
    ]);
    expect(rows.map((row) => row.nested)).toEqual([false, false, true, false]);
    expect(rows[2]).toMatchObject({
      checked: true,
      muted: false,
      waits: false,
    });
  });

  it("holds channel messages off while Questions and requests is, and says why", () => {
    const off = chapterIntelligenceRows({ ask: false, chat_source: false })[2]!;
    expect(off).toMatchObject({ checked: false, muted: true, waits: true });
    expect(off.line).toMatch(/Turn on Questions and requests first\.$/);
    // Still on under an off parent: it can be turned off.
    const on = chapterIntelligenceRows({ ask: false, chat_source: true })[2]!;
    expect(on).toMatchObject({ checked: true, muted: true, waits: false });
  });

  it("reads a missing switch as off", () => {
    expect(chapterIntelligenceRows(null).every((row) => !row.checked)).toBe(
      true,
    );
  });

  it("opens for chapter-config:view, as today", () => {
    expect(chapterIntelligenceAccess(["chapter-config:view"]).reads).toBe(true);
    expect(chapterIntelligenceAccess(["members:view"]).reads).toBe(false);
    expect(chapterIntelligenceAccess(undefined).reads).toBe(false);
  });
});
