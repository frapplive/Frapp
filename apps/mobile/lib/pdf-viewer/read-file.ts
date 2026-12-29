import { onlineManager } from "@tanstack/react-query";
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
/**
 * How often one of a file being read is, with a connection, before it is said
 * to be stuck: some fifteen seconds. A short drop isn't one.
 */
const STUCK_TRIES = 5;
/** The longest wait between tries for a piece of a file already being read. */
const LONGEST_WAIT_MS = 15_000;
/** How long a fresh link is waited for before the one in hand is tried again. */
const FRESH_LINK_WITHIN_MS = 4_000;
/**
 * Pieces on their way at once. The rest wait their turn: a reader who jumps
 * down a long file asks for dozens, and each is a download of its own.
 */
const AT_ONCE = 3;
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
  /** A newly signed link, for when the server refuses this one: it works for an hour. */
  freshUrl?: () => Promise<string | null>;
  /** Told when a piece of a file being read has failed `STUCK_TRIES` times. */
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
  wait = waitOrReconnect,
}: PdfPiecesOptions): PdfPieces {
  openings += 1;
  const place = `${key}-${openings}`;
  const turn = turns(AT_ONCE);
  let link = url;
  /** The server won't give the file for `link` any more. */
  let refused = false;
  let renewing: Promise<void> | null = null;
  /** What the first piece said the file is. */
  let whole: { total: number; tag: string | undefined } | null = null;
  signal.addEventListener("abort", () => void forget(FOLDER, place));

  /**
   * One fresh link for every piece that waits on it, taken whenever it comes:
   * asking again would only start the wait over.
   */
  const renew = (mint: () => Promise<string | null>) =>
    (renewing ??= mint()
      .then(
        (fresh) => {
          if (!fresh) return;
          link = fresh;
          refused = false;
        },
        () => undefined,
      )
      .finally(() => {
        renewing = null;
      }));

  const once = async (
    begin: number,
    end: number,
  ): Promise<PdfPiece | NoPiece> => {
    if (signal.aborted) return "closed";
    const ended = reading();
    const asked = link;
    const saved = await download(
      { key: place, url: asked, name: `${begin}.pdf` },
      FOLDER,
      {
        signal,
        range: { begin, end },
        refused: () => {
          if (asked === link) refused = true;
        },
      },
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
    let connected = 0;
    for (let tries = 1; ; tries += 1) {
      const answer = await turn(() => once(begin, end));
      if (answer !== "download") return answer;
      if (tries >= TRIES && !showing()) return answer;
      if (onlineManager.isOnline()) {
        connected += 1;
        if (connected === STUCK_TRIES) stuck?.();
      }
      await wait(Math.min(1_000 * 2 ** (tries - 1), LONGEST_WAIT_MS));
      if (signal.aborted) return "closed";
      if (!refused || !freshUrl) continue;
      // Not waited for without end: with the connection gone it never comes.
      await Promise.race([renew(freshUrl), wait(FRESH_LINK_WITHIN_MS)]);
    }
  };

  return { first: () => piece(0, FIRST_BYTES), piece };
}

/** Runs what it is given, at most `most` at once, in the order asked. */
function turns(most: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(run: () => Promise<T>): Promise<T> => {
    if (running < most) running += 1;
    else await new Promise<void>((next) => waiting.push(next));
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

/** Waits `ms`, or less when the connection comes back first. */
function waitOrReconnect(ms: number): Promise<void> {
  return new Promise((done) => {
    const over = () => {
      clearTimeout(timer);
      stop();
      done();
    };
    const timer = setTimeout(over, ms);
    const stop = onlineManager.subscribe((online) => {
      if (online) over();
    });
  });
}

/** The whole file's size, from `bytes 0-9/2048`. */
function totalOf(contentRange: string | null): number | null {
  const total = /^bytes \d+-\d+\/(\d+)$/.exec(contentRange ?? "")?.[1];
  return total ? Number(total) : null;
}
