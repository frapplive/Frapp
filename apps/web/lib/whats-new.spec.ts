// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_NOTES, releaseNoteVersion } from "@repo/validation";
import {
  WHATS_NEW_SEEN_STORAGE_KEY,
  accountPredatesNote,
  markWhatsNewSeen,
  readWhatsNewSeen,
  skipWhatsNew,
} from "./whats-new";

// Notes of this spec's own: CI doesn't run it when only the real list changes (#8814).
const notes = vi.hoisted(() => [
  { date: "2026-12-03", title: "Newest", changes: ["One.", "Two."] },
]);
vi.mock("@repo/validation", async () => ({
  ...(await vi.importActual<typeof import("@repo/validation")>(
    "@repo/validation",
  )),
  RELEASE_NOTES: Object.freeze(notes),
}));

const NOTE = { date: "2026-11-09", title: "Batch", changes: ["One."] };

describe("accountPredatesNote", () => {
  it("counts an account made before the entry's day as here before it", () => {
    expect(accountPredatesNote("2026-11-08T23:59:59.000Z", NOTE)).toBe(true);
    expect(accountPredatesNote("2025-01-01T00:00:00.000Z", NOTE)).toBe(true);
  });

  // #6054: the entry is dated by its Eastern day, so the account's day is
  // read there too. 7 PM Eastern on Nov 8 is already Nov 9 in UTC.
  it("reads the account's day in the notes' zone, not UTC", () => {
    expect(accountPredatesNote("2026-11-09T00:00:00.000Z", NOTE)).toBe(true);
    expect(accountPredatesNote("2026-11-09T05:00:00.000Z", NOTE)).toBe(false);
  });

  it("treats an account made on the entry's day or later as new", () => {
    expect(accountPredatesNote("2026-11-09T05:00:00.000Z", NOTE)).toBe(false);
    expect(accountPredatesNote("2026-12-01T10:00:00.000Z", NOTE)).toBe(false);
  });

  it("treats an account of unknown age as new", () => {
    expect(accountPredatesNote(undefined, NOTE)).toBe(false);
    expect(accountPredatesNote(null, NOTE)).toBe(false);
    expect(accountPredatesNote("not a date", NOTE)).toBe(false);
  });
});

describe("the seen marker", () => {
  beforeEach(() => window.localStorage.clear());

  it("reads nothing from a browser that never showed an entry", () => {
    expect(readWhatsNewSeen()).toBeNull();
  });

  it("records the newest entry once the notes are seen", () => {
    markWhatsNewSeen();
    expect(window.localStorage.getItem(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(
      releaseNoteVersion(RELEASE_NOTES[0]!),
    );
  });

  it("records a skipped version as given", () => {
    skipWhatsNew("2026-11-09#3");
    expect(readWhatsNewSeen()).toBe("2026-11-09#3");
  });

  it("never moves the marker back, so a newer entry already shown isn't shown again", () => {
    window.localStorage.setItem(WHATS_NEW_SEEN_STORAGE_KEY, "2099-01-01#4");
    markWhatsNewSeen();
    skipWhatsNew("2026-11-09#3");
    expect(readWhatsNewSeen()).toBe("2099-01-01#4");
  });
});
