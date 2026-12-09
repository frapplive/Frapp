import type { PDFDocumentProxy } from "pdfjs-dist";

/**
 * Browser-only pdf.js glue, for both apps on web: loading a document,
 * tearing it down, and drawing one page into a canvas. The new look's file
 * viewer (3C7, #7299) reads it, and today's backwork bulk upload and file
 * viewer read it through `lib/backwork-bulk/pdf.ts`, so there is one copy
 * of the worker set-up and the teardown queue.
 *
 * pdf.js is imported on first use, so no page downloads it until a PDF is
 * opened; its worker ships from our own bundle, never a CDN. pdf.js parses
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
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(
        new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
        { type: "module" },
      );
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

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  // Wait until no teardown is running; one queued while this waited counts.
  for (let pending = teardown; ; pending = teardown) {
    await pending;
    if (pending === teardown) break;
  }
  // pdf.js transfers the buffer to its worker, so hand it a copy and keep the
  // caller's bytes (the original, which a Blank Copy uploads as-is) intact.
  // pdf.js 6 no longer evaluates font code at all, so there is no eval switch.
  // The decoders and fonts load from our own origin
  // (`scripts/copy-pdfjs-assets.mjs`); without the wasm a JPEG 2000 or JBIG2
  // scan, which is most copier output, renders blank.
  const base = `/pdfjs/${pdfjs.version}/`;
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    enableXfa: false,
    wasmUrl: `${base}wasm/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    iccUrl: `${base}iccs/`,
  });
  try {
    return await task.promise;
  } catch (error) {
    // A document that failed to open still holds its worker-side state.
    void destroyTask(task);
    throw error;
  }
}

/** A page's size in points (its viewport at scale 1). */
export type PdfPageSize = { width: number; height: number };

/** Every page's size, in order, read once when a document opens. */
export async function readPageSizes(
  doc: PDFDocumentProxy,
): Promise<PdfPageSize[]> {
  const sizes: PdfPageSize[] = [];
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    sizes.push({ width, height });
  }
  return sizes;
}

/** A page being drawn: wait for it, or stop it. */
export type PdfDrawing = { done: Promise<void>; cancel: () => void };

/**
 * Draws one page into `canvas` at `scale` device pixels per point, from the
 * document already in memory: nothing is fetched. Form fields are drawn into
 * the page too (pdf.js otherwise leaves them to an HTML layer we don't
 * have). A drawing that is cancelled resolves quietly.
 */
export function drawPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
): PdfDrawing {
  let cancelled = false;
  let task: { promise: Promise<void>; cancel: () => void } | null = null;
  const done = (async () => {
    const { AnnotationMode } = await loadPdfJs();
    const page = await doc.getPage(pageNumber);
    if (cancelled) return;
    const viewport = page.getViewport({ scale });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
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
