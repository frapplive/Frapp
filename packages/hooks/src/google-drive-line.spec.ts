import { describe, expect, it } from "vitest";
import {
  DRIVE_STATE_MARK,
  driveFolderLine,
  driveFolderUrl,
  driveShortfallNote,
} from "./google-drive-line";

const NOW = new Date(2026, 10, 25, 21, 0);
const base = {
  folder_id: "f-1",
  folder_name: "Tau Nu FIJI",
  folder_url: "https://drive.google.com/drive/folders/f-1",
  status: "active" as const,
  last_synced_at: new Date(2026, 10, 25, 20, 40).toISOString(),
  synced_count: 494,
  skipped_count: 0,
  folders_left_out: 0,
  syncing: false,
  who_can_see: null,
};

describe("driveFolderLine", () => {
  it("says when it last synced and what it holds", () => {
    expect(driveFolderLine(base, NOW)).toMatch(
      /^Synced today at 8:40\sPM · 494 files$/,
    );
  });

  it("names what a pass left out instead of hiding it", () => {
    expect(
      driveFolderLine(
        { ...base, skipped_count: 1753, folders_left_out: 209 },
        NOW,
      ),
    ).toMatch(/ · 494 files · 1,753 left out · 209 folders not read$/);
  });

  it("counts while a pass runs", () => {
    expect(driveFolderLine({ ...base, syncing: true }, NOW)).toBe(
      "Syncing · 494 files so far",
    );
  });

  it("says before the first pass", () => {
    expect(
      driveFolderLine({ ...base, last_synced_at: null, synced_count: 1 }, NOW),
    ).toBe("Never synced · 1 file");
  });

  it("says first that Frapp lost the folder", () => {
    expect(driveFolderLine({ ...base, status: "no_access" }, NOW)).toBe(
      "Frapp can't see it in Google Drive",
    );
  });

  it("links a synced folder in Drive", () => {
    expect(driveFolderUrl("a/b")).toBe(
      "https://drive.google.com/drive/folders/a%2Fb",
    );
  });
});

describe("driveShortfallNote", () => {
  const EMAIL = "docs@frapp.example";

  it("says nothing when the pass brought everything in", () => {
    expect(driveShortfallNote(base, EMAIL)).toBeNull();
  });

  it("says why files were left out and folders not read, and who to share those with", () => {
    const short = { ...base, skipped_count: 3, folders_left_out: 2 };
    const note = driveShortfallNote(short, EMAIL);
    expect(note).toMatch(/^Left out: Forms and shortcuts/);
    expect(note).toContain("files Frapp can't download.");
    expect(note).toMatch(
      /Share them with docs@frapp\.example to bring them in\.$/,
    );
    expect(driveShortfallNote(short, null)).toMatch(/Share them with Frapp to/);
  });

  it("waits out a pass and a lost folder", () => {
    expect(
      driveShortfallNote({ ...base, skipped_count: 3, syncing: true }, EMAIL),
    ).toBeNull();
    expect(
      driveShortfallNote(
        { ...base, skipped_count: 3, status: "no_access" },
        EMAIL,
      ),
    ).toBeNull();
  });
});

describe("DRIVE_STATE_MARK", () => {
  it("draws every state its own shape, so colour never tells them apart alone", () => {
    const drawn = Object.values(DRIVE_STATE_MARK.paths);
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it("fits its circle inside its box, past which a phone draws nothing", () => {
    const { box, center, radius } = DRIVE_STATE_MARK;
    expect(center.x + radius).toBeLessThanOrEqual(box);
    expect(center.y + radius).toBeLessThanOrEqual(box);
  });
});
