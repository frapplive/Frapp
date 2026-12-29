import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";
import {
  PIECE_BYTES,
  filePieces,
  readStart,
  readWhole,
  type FileStart,
} from "./pdf-pieces";

/**
 * Browser-only pdf.js glue, for both apps on web: loading a document,
 * tearing it down, and drawing one page into a canvas. The new look's file
 * viewer (3C7, #7299) reads it, and today's backwork bulk upload and file
 * viewer read it through `lib/backwork-bulk/pdf.ts`, so there is one copy
 * of the worker set-up and the teardown queue.
 *
 * pdf.js is imported on first use, so no page downloads it until a PDF is
 * opened; its worker ships from our own bundle, never a CDN, with two steps
 * held back for a file that comes in pieces (`scripts/lib/pdfjs-worker.cjs`).
 * pdf.js parses
 * the bytes and paints a canvas: the file is never loaded as a page
 * (`chapter-docs.md` § Two links).
 */
// The legacy build carries core-js polyfills. The modern build calls APIs
// as new as `Map.prototype.getOrInsertComputed` without them, which older
// Safari and Chrome versions on members' laptops don't have.
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

export type PdfDocument = PDFDocumentProxy;

let pdfjsPromise: Promise<PdfJs> | null = null;

export function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      // Its address, and not `new Worker(new URL(...))`, which would have Next
      // bundle it as page code, where it never starts: Next settles its
      // `typeof window` as a page's.
      const worker = new URL("./pdf-worker.generated.mjs", import.meta.url);
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(worker.href, {
        type: "module",
      });
    }
    return pdfjs;
  });
  // A failed chunk load (a network blip, or a deploy that rotated chunks)
  // mustn't stick: the next call tries again.
  pdfjsPromise.catch(() => {
    pdfjsPromise = null;
  });
  return pdfjsPromise;
}

/**
 * Teardowns still running. Every document shares one worker port, and pdf.js
 * refuses to open a document on a port while another document on it is being
 * destroyed ("the worker is being destroyed"). So teardowns queue here, and a
 * load waits for the queue to drain before it opens anything.
 */
let teardown: Promise<void> = Promise.resolve();

type LoadingTask = { destroy: () => Promise<void> };

/** Tears a document down through its loading task, after any earlier teardown. */
export function destroyPdf(doc: { loadingTask: LoadingTask }): Promise<void> {
  return destroyTask(doc.loadingTask);
}

function destroyTask(task: LoadingTask): Promise<void> {
  teardown = teardown.then(() => task.destroy()).catch(() => undefined);
  return teardown;
}

/** Opens a PDF from all of its bytes. */
export function loadPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  // pdf.js transfers the buffer to its worker, so hand it a copy and keep the
  // caller's bytes (the original, which a Blank Copy uploads as-is) intact.
  return loadDocument(() => ({ data: bytes.slice() }));
}

async function loadDocument(
  source: (pdfjs: PdfJs) => DocumentInitParameters,
  /** Rejects when the file can't go on opening, which pdf.js wouldn't know. */
  refused?: Promise<never>,
): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  // Wait until no teardown is running; one queued while this waited counts.
  for (let pending = teardown; ; pending = teardown) {
    await pending;
    if (pending === teardown) break;
  }
  // pdf.js 6 no longer evaluates font code at all, so there is no eval switch.
  // The decoders and fonts load from our own origin
  // (`scripts/copy-pdfjs-assets.mjs`); without the wasm a JPEG 2000 or JBIG2
  // scan, which is most copier output, renders blank.
  const base = `/pdfjs/${pdfjs.version}/`;
  const task = pdfjs.getDocument({
    ...source(pdfjs),
    enableXfa: false,
    wasmUrl: `${base}wasm/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    iccUrl: `${base}iccs/`,
  });
  try {
    return await (refused
      ? Promise.race([task.promise, refused])
      : task.promise);
  } catch (error) {
    // A document that failed to open still holds its worker-side state.
    void destroyTask(task);
    throw error;
  }
}

/** A page's size in points (its viewport at scale 1). */
export type PdfPageSize = { width: number; height: number };

/**
 * Every page's size, in order. The pages are asked for together, so a long
 * file waits on one round of the worker, not one per page; each page is let
 * go once measured.
 */
async function readPageSizes(doc: PDFDocumentProxy): Promise<PdfPageSize[]> {
  const numbers = Array.from({ length: doc.numPages }, (_, at) => at + 1);
  return Promise.all(numbers.map((number) => readPageSize(doc, number)));
}

async function readPageSize(
  doc: PDFDocumentProxy,
  number: number,
): Promise<PdfPageSize> {
  const page = await doc.getPage(number);
  const { width, height } = page.getViewport({ scale: 1 });
  page.cleanup();
  return { width, height };
}

/** A PDF that is open, and how large each of its pages is, in order. */
export interface OpenPdf {
  doc: PDFDocumentProxy;
  sizes: PdfPageSize[];
}

export interface OpenPdfOptions {
  /** Aborted when the reader leaves: what is on its way stops. */
  signal: AbortSignal;
  /** Whether the reader has a page to look at (`filePieces`). */
  showing: () => boolean;
  /** A newly signed link, for when `url` stops working. */
  freshUrl: () => Promise<string | null>;
  /** Told how large the file is. */
  sized: (bytes: number) => void;
  /** Told when a piece of a file being read isn't coming (`filePieces`). */
  stuck: () => void;
  /** Told when an open file can't go on: a piece of it will never come. */
  failed: (error: unknown) => void;
}

/**
 * The most pages of a file that comes in pieces. How many there are is only
 * what the file says until all of it is here, and a place made for each of a
 * few million would hang the tab.
 */
const MAX_UNCHECKED_PAGES = 10_000;

/**
 * Opens the PDF at `url` for reading. A large one opens from its first pieces,
 * so its first page shows long before all of it is here; every page then has
 * the first one's size, and `rest` settles, once all of it is, on each page's
 * own (and on another document, when this one's list of pages was broken).
 *
 * A file that can't be opened in pieces is read whole and opened from that,
 * because pdf.js mends a damaged file only with every byte in hand.
 */
export async function openPdf(
  url: string,
  options: OpenPdfOptions,
): Promise<OpenPdf & { rest: (() => Promise<OpenPdf>) | null }> {
  const start = await readStart(url, options.signal);
  if (start.total === null) return openWhole(start.bytes, options);
  const { total } = start;
  options.sized(total);
  // Its pieces stop when the reader leaves, and when it is given up on: one
  // still on its way would answer a file that is closed.
  const pieces = new AbortController();
  const { signal } = options;
  signal.addEventListener("abort", () => pieces.abort(signal.reason));
  if (signal.aborted) pieces.abort(signal.reason);
  try {
    return await openInPieces(
      url,
      { ...start, total },
      { ...options, signal: pieces.signal },
    );
  } catch (error) {
    pieces.abort();
    signal.throwIfAborted();
    if (error instanceof Error && error.name === "PasswordException")
      throw error;
    return openWhole(await readWhole(url, options.signal), options);
  }
}

async function openWhole(
  bytes: Uint8Array,
  { sized }: OpenPdfOptions,
): Promise<OpenPdf & { rest: null }> {
  sized(bytes.length);
  return { ...(await openBytes(bytes)), rest: null };
}

async function openBytes(bytes: Uint8Array): Promise<OpenPdf> {
  const doc = await loadPdf(bytes);
  try {
    return { doc, sizes: await readPageSizes(doc) };
  } catch (error) {
    void destroyPdf(doc);
    throw error;
  }
}

async function openInPieces(
  url: string,
  start: FileStart & { total: number },
  { signal, showing, freshUrl, stuck, failed }: OpenPdfOptions,
): Promise<OpenPdf & { rest: () => Promise<OpenPdf> }> {
  const read = filePieces({ url, signal, start, showing, freshUrl, stuck });
  let refuse: (error: unknown) => void = () => undefined;
  const refused = new Promise<never>((_, reject) => {
    refuse = reject;
  });
  // Nothing may be waiting on it by the time it is refused.
  refused.catch(() => undefined);
  signal.addEventListener("abort", () => refuse(signal.reason));
  let opened = false;

  const doc = await loadDocument((pdfjs) => {
    const range = new pdfjs.PDFDataRangeTransport(
      start.total,
      start.bytes,
      true,
    );
    range.requestDataRange = (begin: number, end: number) => {
      read(begin, end).then(
        (bytes) => {
          if (!signal.aborted) range.onDataRange(begin, bytes);
        },
        (error: unknown) => {
          if (signal.aborted) return;
          if (opened) failed(error);
          else refuse(error);
        },
      );
    };
    return { range, rangeChunkSize: PIECE_BYTES, disableStream: true };
  }, refused);
  try {
    if (doc.numPages > MAX_UNCHECKED_PAGES) throw new Error("TooManyPages");
    const first = await Promise.race([readPageSize(doc, 1), refused]);
    opened = true;
    return {
      doc,
      sizes: Array.from({ length: doc.numPages }, () => first),
      rest: () => settle(doc),
    };
  } catch (error) {
    void destroyPdf(doc);
    throw error;
  }
}

/** Every page's own size, once all of a file opened in pieces is here. */
async function settle(doc: PDFDocumentProxy): Promise<OpenPdf> {
  await doc.getDownloadInfo();
  try {
    return { doc, sizes: await readPageSizes(doc) };
  } catch {
    // Its list of pages is broken, which pdf.js mends only as it opens a file
    // from all of its bytes.
    return openBytes(await doc.getData());
  }
}

/**
 * The most pixels one page's canvas may hold: Safari's limit for a canvas
 * (4096 × 4096), which is lower than Chrome's and Firefox's. A page asked
 * for at more is drawn at the most this allows and stretched to its room,
 * soft rather than blank.
 */
const MAX_CANVAS_PIXELS = 4096 * 4096;

/** A page being drawn: wait for it, or stop it. */
export type PdfDrawing = { done: Promise<void>; cancel: () => void };

/**
 * Draws one page into `canvas` at `scale` device pixels per point (at most
 * `MAX_CANVAS_PIXELS`), once what it is made of is here. Form fields are drawn into
 * the page too (pdf.js otherwise leaves them to an HTML layer we don't
 * have). A drawing that is cancelled resolves quietly.
 */
export function drawPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  /** Told the page's own size, before it is drawn. */
  onSize?: (size: PdfPageSize) => void,
): PdfDrawing {
  let cancelled = false;
  let task: { promise: Promise<void>; cancel: () => void } | null = null;
  const done = (async () => {
    const { AnnotationMode } = await loadPdfJs();
    const page = await doc.getPage(pageNumber);
    if (cancelled) return;
    const base = page.getViewport({ scale: 1 });
    onSize?.({ width: base.width, height: base.height });
    const most = Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height));
    const viewport = page.getViewport({ scale: Math.min(scale, most) });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    task = page.render({
      canvas,
      viewport,
      annotationMode: AnnotationMode.ENABLE,
    });
    try {
      await task.promise;
    } catch (error) {
      if (cancelled) return;
      throw error;
    } finally {
      // pdf.js keeps a drawn page's operations and decoded images until it
      // is told to let them go; without this a long scan grows without end.
      page.cleanup();
    }
  })();
  return {
    done,
    cancel: () => {
      cancelled = true;
      task?.cancel();
    },
  };
}

/** Safari keeps canvas memory until the element is shrunk. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
