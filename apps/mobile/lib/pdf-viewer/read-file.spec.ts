import { File } from "expo-file-system";
import { describe, expect, it, vi } from "vitest";
import {
  FIRST_BYTES,
  MAX_VIEWER_BYTES,
  type PdfPiecesOptions,
  pdfPieces,
} from "./read-file";

const KB = 1024;
const MB = 1024 * KB;

/** Storage holding one file, which answers ranges of it as Supabase does. */
function storage(total: number, { ranges = true, etag = '"v1"' } = {}) {
  const closing = new AbortController();
  const cached: { size: number; delete: () => void }[] = [];
  let answer: { size: number } = { size: 0 };
  const place = { total, etag, showing: false };
  const download = vi.fn<NonNullable<PdfPiecesOptions["download"]>>(
    async (file, _folder, options) => {
      const range = options!.range!;
      const until = Math.min(range.end, place.total);
      answer = { size: ranges ? until - range.begin : place.total };
      return {
        uri: `file:///cache/${file.key}/${file.name}`,
        partial: ranges,
        headers: {
          ETag: place.etag,
          ...(ranges
            ? {
                "Content-Range": `bytes ${range.begin}-${until - 1}/${place.total}`,
              }
            : {}),
        },
      };
    },
  );
  const open = vi.fn((uri: string) => {
    const file = {
      uri,
      size: answer.size,
      base64: vi.fn(async () => "JVBERi0="),
      delete: vi.fn(),
    };
    cached.push(file);
    return file;
  });
  const waits: number[] = [];
  const settings: PdfPiecesOptions = {
    key: "doc-1",
    url: "https://signed",
    signal: closing.signal,
    showing: () => place.showing,
    open,
    download,
    forget: vi.fn(async () => undefined),
    wait: async (ms) => void waits.push(ms),
  };
  return { place, download, open, cached, closing, waits, settings };
}

describe("reading a PDF for the viewer a piece at a time (#7300, #9236)", () => {
  it("asks for the first piece alone, and drops its copy once read", async () => {
    const { settings, download, cached } = storage(20 * MB);
    await expect(pdfPieces(settings).first()).resolves.toEqual({
      begin: 0,
      total: 20 * MB,
      base64: "JVBERi0=",
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://signed", name: "0.pdf" }),
      "documents-view",
      { signal: settings.signal, range: { begin: 0, end: FIRST_BYTES } },
    );
    expect(cached[0]!.delete).toHaveBeenCalledTimes(1);
  });

  it("has all of a small file in the first piece", async () => {
    const { settings } = storage(300 * KB);
    await expect(pdfPieces(settings).first()).resolves.toMatchObject({
      begin: 0,
      total: 300 * KB,
    });
  });

  it("reads the piece pdf.js asks for, the file's last being shorter", async () => {
    const { settings, download } = storage(20 * MB + 10);
    const pieces = pdfPieces(settings);
    await pieces.first();
    await expect(
      pieces.piece(20 * MB, 20 * MB + 256 * KB),
    ).resolves.toMatchObject({ begin: 20 * MB, total: 20 * MB + 10 });
    expect(download.mock.lastCall![2]!.range).toEqual({
      begin: 20 * MB,
      end: 20 * MB + 256 * KB,
    });
  });

  it("takes the whole file from a server that sends it all", async () => {
    const { settings } = storage(3 * MB, { ranges: false });
    await expect(pdfPieces(settings).first()).resolves.toMatchObject({
      begin: 0,
      total: 3 * MB,
    });
  });

  it("is too large past the cap, known from the first piece and not read", async () => {
    for (const ranges of [true, false]) {
      const { settings, download, open } = storage(MAX_VIEWER_BYTES + 1, {
        ranges,
      });
      await expect(pdfPieces(settings).first()).resolves.toBe("too-large");
      expect(download).toHaveBeenCalledTimes(1);
      const file = open.mock.results[0]!.value;
      expect(file.base64).not.toHaveBeenCalled();
      expect(file.delete).toHaveBeenCalledTimes(1);
    }
  });

  it("opens the downloaded copy with expo-file-system's File by default", async () => {
    const base64 = vi.mocked(File.prototype.base64);
    base64.mockClear();
    base64.mockResolvedValueOnce("JVBERi0=");
    // The suite's File is always 1024 bytes.
    const { settings } = storage(1024);
    await expect(
      pdfPieces({ ...settings, open: undefined }).first(),
    ).resolves.toMatchObject({ base64: "JVBERi0=" });
    expect((base64.mock.contexts[0] as File).uri).toMatch(/doc-1-\d+\/0\.pdf$/);
  });

  it("gives each opening its own place, so one closing can't delete the next's file", async () => {
    const { settings, download, closing } = storage(20 * MB);
    const next = new AbortController();
    await pdfPieces(settings).first();
    await pdfPieces({ ...settings, signal: next.signal }).first();
    const [first, second] = download.mock.calls.map(([file]) => file.key);
    expect(first).not.toBe(second);
    closing.abort();
    expect(settings.forget).toHaveBeenCalledTimes(1);
    expect(settings.forget).toHaveBeenCalledWith("documents-view", first);
  });

  describe("when a piece doesn't come", () => {
    it("tries once more on a fresh link, then says so, while nothing is showing", async () => {
      const { settings, download } = storage(20 * MB);
      download.mockResolvedValue(null);
      const freshUrl = vi.fn(async () => "https://signed/fresh");
      await expect(
        pdfPieces({ ...settings, freshUrl }).first(),
      ).resolves.toBe("download");
      expect(download.mock.calls.map(([file]) => file.url)).toEqual([
        "https://signed",
        "https://signed/fresh",
      ]);
    });

    it("keeps trying once the file is showing, waiting longer each time, and says it is stuck once", async () => {
      const { settings, download, place, waits } = storage(20 * MB);
      const stuck = vi.fn();
      const pieces = pdfPieces({ ...settings, stuck });
      await pieces.first();
      place.showing = true;
      for (let i = 0; i < 6; i += 1) download.mockResolvedValueOnce(null);
      await expect(pieces.piece(MB, 2 * MB)).resolves.toMatchObject({
        begin: MB,
      });
      expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 15_000]);
      expect(stuck).toHaveBeenCalledTimes(1);
    });

    it("keeps the link it has when no fresh one can be had", async () => {
      const { settings, download } = storage(20 * MB);
      download.mockResolvedValueOnce(null);
      const freshUrl = vi.fn(async () => {
        throw new Error("offline");
      });
      await expect(
        pdfPieces({ ...settings, freshUrl }).first(),
      ).resolves.toMatchObject({ begin: 0 });
      expect(download.mock.lastCall![0].url).toBe("https://signed");
    });

    it("asks again for one cut short on the way", async () => {
      const { settings, open, download } = storage(20 * MB);
      open.mockImplementationOnce((uri) => ({
        uri,
        size: 1000,
        base64: vi.fn(async () => "JVBERi0="),
        delete: vi.fn(),
      }));
      await expect(pdfPieces(settings).first()).resolves.toMatchObject({
        begin: 0,
      });
      expect(download).toHaveBeenCalledTimes(2);
    });

    it("asks again when the copy can't be read, and keeps its result when the copy can't be deleted", async () => {
      const { settings, open } = storage(20 * MB);
      const broken = {
        uri: "file:///x.pdf",
        size: FIRST_BYTES,
        base64: vi.fn(async () => {
          throw new Error("disk");
        }),
        delete: vi.fn(() => {
          throw new Error("missing");
        }),
      };
      open.mockReturnValueOnce(broken as never);
      await expect(pdfPieces(settings).first()).resolves.toMatchObject({
        base64: "JVBERi0=",
      });
      expect(broken.delete).toHaveBeenCalledTimes(1);
    });
  });

  it("never puts another version's bytes with those already here", async () => {
    const { settings, place } = storage(20 * MB);
    const pieces = pdfPieces(settings);
    await pieces.first();
    place.showing = true;
    place.etag = '"v2"';
    await expect(pieces.piece(MB, 2 * MB)).resolves.toBe("changed");
    place.etag = 'W/"v1"'; // the same one, as a cache on the way may name it
    await expect(pieces.piece(MB, 2 * MB)).resolves.toMatchObject({ begin: MB });
    place.total = 19 * MB;
    await expect(pieces.piece(MB, 2 * MB)).resolves.toBe("changed");
  });

  it("stops trying when the reader leaves, and says each download is over", async () => {
    const { settings, download, closing, place } = storage(20 * MB);
    place.showing = true;
    const ended: boolean[] = [];
    const reading = () => (ok: boolean) => void ended.push(ok);
    download.mockResolvedValueOnce(null);
    download.mockImplementationOnce(async () => {
      closing.abort();
      return null;
    });
    await expect(pdfPieces({ ...settings, reading }).first()).resolves.toBe(
      "closed",
    );
    expect(download).toHaveBeenCalledTimes(2);
    // Being left behind is not a failure.
    expect(ended).toEqual([false, true]);
  });
});
