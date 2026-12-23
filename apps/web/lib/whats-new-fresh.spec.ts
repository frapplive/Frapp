// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { RELEASE_NOTES, releaseNoteGroups } from "@repo/validation";
import {
  WHATS_NEW_SNAPSHOT_STORAGE_KEY,
  resetWhatsNewFreshForTests,
  startWhatsNewFresh,
} from "./whats-new-fresh";

// Notes of this spec's own: CI doesn't run it when only the real list changes (#8814).
const notes = vi.hoisted(() => [
  {
    date: "2026-12-03",
    title: "Newest",
    changes: ["Chat: a deleted message now disappears.", "Tasks can repeat every week."],
    web: ["Members: the roster now sorts by last name."],
  },
]);
vi.mock("@repo/validation", async () => ({
  ...(await vi.importActual<typeof import("@repo/validation")>("@repo/validation")),
  RELEASE_NOTES: Object.freeze(notes),
}));

const newest = RELEASE_NOTES[0]!;
const lines = releaseNoteGroups(newest).flatMap((group) => group.lines);

afterEach(() => {
  resetWhatsNewFreshForTests();
  window.localStorage.clear();
});

describe("startWhatsNewFresh", () => {
  it("marks nothing in a browser with no snapshot, and stores one", () => {
    expect(startWhatsNewFresh()).toEqual([]);
    const stored = JSON.parse(
      window.localStorage.getItem(WHATS_NEW_SNAPSHOT_STORAGE_KEY)!,
    );
    expect(stored).toEqual({ date: newest.date, lines, fresh: [] });
  });

  it("marks the lines this deploy added to the day the last one had", () => {
    window.localStorage.setItem(
      WHATS_NEW_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        date: newest.date,
        lines: lines.slice(0, 1),
        fresh: [],
      }),
    );
    expect(startWhatsNewFresh()).toEqual(lines.slice(1));
  });

  it("works it out once per page load", () => {
    const first = startWhatsNewFresh();
    window.localStorage.removeItem(WHATS_NEW_SNAPSHOT_STORAGE_KEY);
    expect(startWhatsNewFresh()).toBe(first);
  });
});
