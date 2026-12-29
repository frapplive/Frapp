import { describe, expect, it } from "vitest";
import { fileKind } from "./document-library";
import { isPdfAttachment, previewKind, previewLabel } from "./preview-kind";

/** Which files the viewers on web and the phone draw in place (moved from today's viewer's spec, #7299). */

function doc(content_type: string | null, storage_path = "c/documents/x/file") {
  return { content_type, storage_path, meeting_id: null };
}

const BYLAWS = doc("application/pdf");
const PHOTO = doc("image/jpeg");
const BUDGET = doc("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

describe("previewKind", () => {
  it("previews PDFs, chat's raster images and Office files, and nothing else", () => {
    expect(previewKind(BYLAWS)).toBe("pdf");
    expect(previewKind(PHOTO)).toBe("image");
    expect(previewKind(doc("image/png; charset=binary"))).toBe("image");
    expect(previewKind(BUDGET)).toBe("office");
    expect(previewKind(doc("text/plain"))).toBe("none");
    // SVG isn't uploadable, and wouldn't preview if it were: chat's list.
    expect(previewKind(doc("image/svg+xml"))).toBe("none");
  });

  it("falls back to the stored extension only when no useful type was recorded", () => {
    expect(previewKind(doc(null, "c/documents/x/minutes.pdf"))).toBe("pdf");
    expect(previewKind(doc(null, "c/documents/x/minutes.docx"))).toBe("office");
    // The declared type wins over the name, even an unrecognised one the
    // filter groups by its extension.
    expect(previewKind(doc("text/plain", "c/documents/x/minutes.pdf"))).toBe("none");
    const legacy = doc("application/x-pdf", "c/documents/x/minutes.pdf");
    expect(fileKind(legacy)).toBe("pdf");
    expect(previewKind(legacy)).toBe("none");
  });

  // #3959: the File type filter called this an Image while the viewer showed
  // a bare "File" card. Both now read `classifyFile`.
  it("previews an older row's photo the File type filter calls an Image", () => {
    const old = doc(null, "c/documents/x/rush.JPG");
    expect(fileKind(old)).toBe("image");
    expect(previewKind(old)).toBe("image");
    const generic = doc("application/octet-stream", "c/documents/x/rush.png");
    expect(fileKind(generic)).toBe("image");
    expect(previewKind(generic)).toBe("image");
    // Grouped as an image, but not one a browser draws.
    expect(previewKind(doc(null, "c/documents/x/logo.svg"))).toBe("none");
  });
});

describe("previewLabel", () => {
  it("names a kind by the library's word, and one whose like is drawn as a file", () => {
    expect(previewLabel(doc("text/plain"))).toBe("Text file");
    expect(previewLabel(BUDGET)).toBe("File");
    expect(previewLabel(doc(null, "c/documents/x/logo.svg"))).toBe("File");
  });
});

describe("isPdfAttachment", () => {
  it("goes by the type a message's file was sent with, then by its name", () => {
    const file = (filename: string, content_type: string | null) =>
      isPdfAttachment({ filename, content_type });
    expect(file("Dues", "application/pdf")).toBe(true);
    expect(file("Dues.PDF", null)).toBe(true);
    expect(file("Dues.pdf", "application/octet-stream")).toBe(true);
    expect(file("Dues.pdf", "text/html")).toBe(false);
    expect(file("Dues.docx", null)).toBe(false);
  });
});
