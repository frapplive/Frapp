import { describe, expect, it } from "vitest";
import { OFFICE_FILE_TYPES, officeFileType } from "./document-file-kind";
import { contentTypeByExtension } from "./upload-allowlists";

describe("officeFileType", () => {
  it.each(OFFICE_FILE_TYPES)(
    "knows a %s by its declared type or, with none recorded, its name",
    (type) => {
      const declared = contentTypeByExtension("document")[type];
      expect(declared).toBeTruthy();
      expect(officeFileType({ content_type: declared })).toBe(type);
      expect(
        officeFileType({
          content_type: null,
          storage_path: `chapters/c/documents/d/Budget.${type}`,
        }),
      ).toBe(type);
    },
  );

  it("is null for what Frapp already shows, for text, and for a row with no file", () => {
    for (const content_type of [
      "application/pdf",
      "image/png",
      "text/csv",
      "text/plain",
    ]) {
      expect(
        officeFileType({ content_type, storage_path: "a/b.docx" }),
      ).toBeNull();
    }
    expect(
      officeFileType({ content_type: null, storage_path: null }),
    ).toBeNull();
  });
});
