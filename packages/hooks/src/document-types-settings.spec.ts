import { describe, expect, it } from "vitest";
import {
  NO_DOCUMENT_TYPE,
  canManageDocumentTypes,
  documentTypeChoices,
  documentTypeDraftUnmet,
  documentTypeRows,
} from "./document-types-settings";

const row = (id: string, name: string, sort_order: number) => ({
  id,
  chapter_id: "c1",
  name,
  sort_order,
  created_at: "2026-12-01T00:00:00Z",
});
const TYPES = [row("t1", "Bylaws", 0), row("t2", "Minutes", 1)];

describe("document types settings (#7900)", () => {
  it("lets only chapter_docs:manage change them", () => {
    expect(canManageDocumentTypes(["chapter_docs:manage"])).toBe(true);
    expect(canManageDocumentTypes(["*"])).toBe(true);
    expect(
      canManageDocumentTypes(["chapter_docs:upload", "members:view"]),
    ).toBe(false);
    expect(canManageDocumentTypes(null)).toBe(false);
  });

  it("offers No type first, then the list in its order", () => {
    expect(documentTypeChoices(TYPES)).toEqual([
      { value: NO_DOCUMENT_TYPE, label: "No type" },
      { value: "Bylaws", label: "Bylaws" },
      { value: "Minutes", label: "Minutes" },
    ]);
  });

  it("reads anything but a list as no types", () => {
    expect(documentTypeRows(undefined)).toEqual([]);
    expect(documentTypeRows({ error: "x" })).toEqual([]);
    expect(documentTypeRows(TYPES)).toHaveLength(2);
  });

  it("says why a name can't be saved", () => {
    expect(documentTypeDraftUnmet("  ", null, TYPES)).toBe(
      "Give the type a name.",
    );
    expect(documentTypeDraftUnmet("--", null, TYPES)).toBe(
      "Give the type a name.",
    );
    // Told apart as the server tells them: case and punctuation don't count.
    expect(documentTypeDraftUnmet("by-laws", null, TYPES)).toBe(
      "A type already has that name.",
    );
    expect(documentTypeDraftUnmet("Budget", null, TYPES)).toBeNull();
    expect(documentTypeDraftUnmet("Bylaws", TYPES[0]!, TYPES)).toBe(
      "Nothing has changed.",
    );
    // Its own name, respelled, is a rename.
    expect(documentTypeDraftUnmet("By-Laws", TYPES[0]!, TYPES)).toBeNull();
  });
});
