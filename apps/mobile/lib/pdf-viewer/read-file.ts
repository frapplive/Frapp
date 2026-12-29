import { File } from "expo-file-system";
import {
  downloadRemoteFile,
  forgetRemoteFiles,
  headerValue,
} from "@/lib/share-remote-file";

/**
 * The PDF's bytes for the viewer page, a piece at a time (3C8, #7300, #9236):
 * the first when the file is opened, which is all of a small one, and then
 * whatever pdf.js asks for. So a scan of 20 MB shows its first page once that
 * page is here, not once all of it is.
 *
 * Downloading writes the bytes to disk whatever the link serves them as, so
 * the file is never shown as a page (`chapter-docs.md` § Two links); the
 * page parses the bytes with pdf.js.
 */

/** The first piece. A file this size or smaller comes in one trip. */
export const FIRST_BYTES = 512 * 1024;

/**
 * The largest PDF the phone draws (#7300): past it, a tap hands the file to
 * the share sheet as before. Base64 over the bridge and pdf.js's copy of
 * the bytes hold several times the file in memory, which an older Android
 * phone can't spare for a large scan.
 */
export const MAX_VIEWER_BYTES = 50 * 1024 * 1024;

/** How often a piece is asked for before a file with nothing drawn has failed. */
const TRIES = 2;
const STUCK_TRIES = 3;
/** The longest wait between tries for a piece of a file already being read. */
const LONGEST_WAIT_MS = 15_000;
const FOLDER = "documents-view";

/** Some of the file, as base64, from byte `begin` of its `total`. */
export interface PdfPiece {
  begin: number;
  total: number;
  base64: string;
}

/**
 * Why there is no piece: `download` (it couldn't be downloaded or read),
 * `too-large` (past `MAX_VIEWER_BYTES`), `changed` (another file answers now,
 * so its bytes can't be put with those already here) or `closed` (the reader
 * left, so nobody wants it).
 */
export type NoPiece = "download" | "too-large" | "changed" | "closed";

export interface PdfPieces {
  first: () => Promise<PdfPiece | NoPiece>;
  /** The bytes from `begin` up to `end`, which isn't included. */
  piece: (begin: number, end: number) => Promise<PdfPiece | NoPiece>;
}

interface Cached {
  size: number;
  base64(): Promise<string>;
  delete(): void;
}

export interface PdfPiecesOptions {
  /** Names the file's place in the cache. */
  key: string;
  url: string;
  /** Aborted when the reader leaves: what is on its way stops. */
  signal: AbortSignal;
  /**
   * Whether the reader has pages to look at. Until then a piece that won't
   * come is soon a failure to say. After, it is tried for as long as the file
   * is open, because a failure would take away what they are reading.
   */
  showing: () => boolean;
  /** A newly signed link for the next try: a link works for an hour. */
  freshUrl?: () => Promise<string | null>;
  /** Told once a piece of a file being read has failed `STUCK_TRIES` times. */
  stuck?: () => void;
  /** Told of each download, and by what it returns how that ended. */
  reading?: () => (ok: boolean) => void;
  open?: (uri: string) => Cached;
  download?: typeof downloadRemoteFile;
  forget?: typeof forgetRemoteFiles;
  wait?: (ms: number) => Promise<void>;
}

/** Each opening has its own place, so one closing can't delete the next's. */
let openings = 0;

export function pdfPieces({
  key,
  url,
  signal,
  showing,
  freshUrl,
  stuck,
  reading = () => () => undefined,
  open = (uri) => new File(uri),
  download = downloadRemoteFile,
  forget = forgetRemoteFiles,
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}: PdfPiecesOptions): PdfPieces {
  openings += 1;
  const place = `${key}-${openings}`;
  let link = url;
  /** What the first piece said the file is. */
  let whole: { total: number; tag: string | undefined } | null = null;
  signal.addEventListener("abort", () => void forget(FOLDER, place));

  const once = async (
    begin: number,
    end: number,
  ): Promise<PdfPiece | NoPiece> => {
    const ended = reading();
    const saved = await download(
      { key: place, url: link, name: `${begin}.pdf` },
      FOLDER,
      { signal, range: { begin, end } },
    );
    // One the reader left behind didn't fail.
    ended(saved !== null || signal.aborted);
    if (signal.aborted) return "closed";
    if (!saved) return "download";
    let cached: Cached | undefined;
    try {
      cached = open(saved.uri);
      const total = saved.partial
        ? totalOf(headerValue(saved.headers, "content-range"))
        : cached.size;
      if (total === null) return "download";
      if (total > MAX_VIEWER_BYTES) return "too-large";
      const tag = headerValue(saved.headers, "etag")?.replace(/^W\//, "");
      whole ??= { total, tag };
      if (whole.total !== total) return "changed";
      if (whole.tag && tag && whole.tag !== tag) return "changed";
      const from = saved.partial ? begin : 0;
      const until = saved.partial ? Math.min(end, total) : total;
      // Cut short on the way: pdf.js would take it for the whole piece.
      if (cached.size !== until - from) return "download";
      const base64 = await cached.base64();
      if (signal.aborted) return "closed";
      return base64 ? { begin: from, total, base64 } : "download";
    } catch {
      return "download";
    } finally {
      try {
        cached?.delete();
      } catch {
        // Cached copy cleanup is best-effort; never mask the read result.
      }
    }
  };

  const piece = async (
    begin: number,
    end: number,
  ): Promise<PdfPiece | NoPiece> => {
    for (let tries = 1; ; tries += 1) {
      const answer = await once(begin, end);
      if (answer !== "download") return answer;
      if (tries >= TRIES && !showing()) return answer;
      if (tries === STUCK_TRIES) stuck?.();
      await wait(Math.min(1_000 * 2 ** (tries - 1), LONGEST_WAIT_MS));
      if (signal.aborted) return "closed";
      link = (await freshUrl?.().catch(() => null)) ?? link;
      if (signal.aborted) return "closed";
    }
  };

  return { first: () => piece(0, FIRST_BYTES), piece };
}

/** The whole file's size, from `bytes 0-9/2048`. */
function totalOf(contentRange: string | null): number | null {
  const total = /^bytes \d+-\d+\/(\d+)$/.exec(contentRange ?? "")?.[1];
  return total ? Number(total) : null;
}
