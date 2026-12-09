import { describe, expect, it, vi } from "vitest";
import { readPdfBase64 } from "./read-file";

describe("reading a PDF for the viewer (#7300)", () => {
  const read = () => ({
    readAsStringAsync: vi.fn(async () => "JVBERi0="),
    deleteAsync: vi.fn(async () => undefined),
  });

  it("downloads it into the cache, reads it as base64 and drops the copy", async () => {
    const fs = read();
    const download = vi.fn(async () => ({
      uri: "file:///cache/documents-view/doc-1/file.pdf",
      headers: {},
    }));
    await expect(
      readPdfBase64({ key: "doc-1", url: "https://signed" }, fs, download),
    ).resolves.toBe("JVBERi0=");
    expect(download).toHaveBeenCalledWith(
      { key: "doc-1", url: "https://signed", name: "file.pdf" },
      "documents-view",
    );
    expect(fs.readAsStringAsync).toHaveBeenCalledWith(
      "file:///cache/documents-view/doc-1/file.pdf",
      { encoding: "base64" },
    );
    expect(fs.deleteAsync).toHaveBeenCalledWith(
      "file:///cache/documents-view/doc-1/file.pdf",
      { idempotent: true },
    );
  });

  it("is null when the download fails (an expired link) or the read does", async () => {
    const fs = read();
    await expect(
      readPdfBase64({ key: "doc-1", url: "https://old" }, fs, vi.fn(async () => null)),
    ).resolves.toBeNull();
    expect(fs.readAsStringAsync).not.toHaveBeenCalled();

    const broken = read();
    broken.readAsStringAsync.mockRejectedValueOnce(new Error("disk"));
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        broken,
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBeNull();
    expect(broken.deleteAsync).toHaveBeenCalled();
  });
});
