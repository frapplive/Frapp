import { describe, expect, it } from "vitest";
import { fileRowWords, fileTile } from "./file-tile";
import { documentRow } from "./resources-fixtures";

const NOW = new Date(2026, 11, 8, 12);

describe("a file's row", () => {
  it("draws its kind in letters, and minutes and anything else as a symbol", () => {
    expect(fileTile("spreadsheet")).toEqual({ says: "XLS", color: "green" });
    expect(fileTile("minutes").says).toBeNull();
    expect(fileTile("other")).toEqual({ says: null, color: "plain" });
  });

  it("says where it lives and when it changed, and aloud what it is too", () => {
    const doc = documentRow("Fall budget", {
      content_type: "text/csv",
      created_at: new Date(2026, 9, 25, 12).toISOString(),
    });
    expect(fileRowWords(doc, { where: "Finance", now: NOW })).toEqual({
      title: "Fall budget",
      meta: "Finance · October 25",
      label: "Fall budget, Sheet, Finance, October 25",
    });
    expect(fileRowWords(doc, { now: NOW }).meta).toBe("October 25");
  });

  it("says aloud that a copy is from Google Drive", () => {
    const doc = documentRow("Rules", { drive_file_id: "drive-1" });
    expect(fileRowWords(doc, { now: NOW }).label).toMatch(
      /, From Google Drive$/,
    );
  });
});
