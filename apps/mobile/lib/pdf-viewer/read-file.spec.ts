import { File } from "expo-file-system";
import { describe, expect, it, vi } from "vitest";
import { MAX_VIEWER_BYTES, readPdfBase64 } from "./read-file";

describe("reading a PDF for the viewer (#7300)", () => {
  const makeFile = (size = 1024, exists = true) => ({
    exists,
    size,
    base64: vi.fn(async () => "JVBERi0="),
    delete: vi.fn(),
  });

  it("downloads it into the cache, reads it as base64 and drops the copy", async () => {
    const cached = makeFile();
    const open = vi.fn(() => cached);
    const download = vi.fn(async () => ({
      uri: "file:///cache/documents-view/doc-1/file.pdf",
      headers: {},
    }));
    await expect(
      readPdfBase64({ key: "doc-1", url: "https://signed" }, open, download),
    ).resolves.toBe("JVBERi0=");
    expect(download).toHaveBeenCalledWith(
      { key: "doc-1", url: "https://signed", name: "file.pdf" },
      "documents-view",
    );
    expect(open).toHaveBeenCalledWith(
      "file:///cache/documents-view/doc-1/file.pdf",
    );
    expect(cached.base64).toHaveBeenCalledTimes(1);
    expect(cached.delete).toHaveBeenCalledTimes(1);
  });

  it("opens the downloaded URI with expo-file-system File by default, reads base64, and deletes the copy", async () => {
    const base64 = vi.mocked(File.prototype.base64);
    const deleteFile = vi.mocked(File.prototype.delete);
    base64.mockClear();
    deleteFile.mockClear();
    base64.mockResolvedValueOnce("JVBERi0=");

    const uri = "file:///cache/documents-view/doc-1/file.pdf";
    const download = vi.fn(async () => ({ uri, headers: {} }));

    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        undefined,
        download,
      ),
    ).resolves.toBe("JVBERi0=");

    expect(base64).toHaveBeenCalledTimes(1);
    expect((base64.mock.contexts[0] as File).uri).toBe(uri);
    expect(deleteFile).toHaveBeenCalledTimes(1);
    expect((deleteFile.mock.contexts[0] as File).uri).toBe(uri);
  });

  it("is null when the download fails (an expired link) and opens nothing", async () => {
    const open = vi.fn(() => makeFile());
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://old" },
        open,
        vi.fn(async () => null),
      ),
    ).resolves.toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it("is null when opening the downloaded path throws", async () => {
    const open = vi.fn(() => {
      throw new Error("bad path");
    });
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        open,
        vi.fn(async () => ({ uri: "not-a-uri", headers: {} })),
      ),
    ).resolves.toBeNull();
  });

  it("is null when reading base64 rejects and still deletes the copy", async () => {
    const broken = makeFile();
    broken.base64.mockRejectedValueOnce(new Error("disk"));
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        vi.fn(() => broken),
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBeNull();
    expect(broken.delete).toHaveBeenCalledTimes(1);
  });

  it("is too large past the cap, checked on the downloaded file, not read, and deleted", async () => {
    const cached = makeFile(MAX_VIEWER_BYTES + 1);
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        vi.fn(() => cached),
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBe("too-large");
    expect(cached.base64).not.toHaveBeenCalled();
    expect(cached.delete).toHaveBeenCalledTimes(1);
  });

  it("keeps its result when deleting the cached copy throws", async () => {
    const ok = makeFile();
    ok.delete.mockImplementationOnce(() => {
      throw new Error("missing");
    });
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        vi.fn(() => ok),
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBe("JVBERi0=");

    const tooLarge = makeFile(MAX_VIEWER_BYTES + 1);
    tooLarge.delete.mockImplementationOnce(() => {
      throw new Error("missing");
    });
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        vi.fn(() => tooLarge),
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBe("too-large");

    const failed = makeFile();
    failed.base64.mockRejectedValueOnce(new Error("disk"));
    failed.delete.mockImplementationOnce(() => {
      throw new Error("missing");
    });
    await expect(
      readPdfBase64(
        { key: "doc-1", url: "https://signed" },
        vi.fn(() => failed),
        vi.fn(async () => ({ uri: "file:///x.pdf", headers: {} })),
      ),
    ).resolves.toBeNull();
  });
});
