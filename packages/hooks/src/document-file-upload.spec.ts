import { describe, expect, it } from "vitest";
import { titleFromFilename } from "./document-file-upload";

describe("titleFromFilename", () => {
  it.each([
    ["fall-2026-bylaws-revision.pdf", "Fall 2026 bylaws revision"],
    ["IFC_Risk_Policy.docx", "IFC Risk Policy"],
    ["exec minutes 10-12.pdf", "Exec minutes 10-12"],
    ["scan_0042.pdf", "Scan 0042"],
    ["README", "README"],
    [".pdf", ".pdf"],
  ])("%s reads %s", (name, title) => {
    expect(titleFromFilename(name)).toBe(title);
  });
});
