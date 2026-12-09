import { MemberFacingError } from "@repo/hooks/error-copy";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { assembleFlatPdf, type FlatPage } from "./assemble";
import type { BoxesByPage } from "./geometry";
import { placedPageText, redactRenderedPage } from "./flatten-page";
import { namePatterns, suggestPageBoxes, type RosterName } from "./suggest-boxes";
import {
  destroyPdf,
  loadPdf,
  loadPdfJs,
  releaseCanvas,
} from "@/frapp/ui/pdf";

/**
 * Browser-only pdf.js glue for backwork bulk upload (#3499): page previews
 * for the editor, and flattening. Loading and teardown are the shared glue in
 * `frapp/ui/pdf.ts` (moved there for the new look's file viewer, #7299), so
 * the worker and its teardown queue are one copy.
 */
export { destroyPdf, loadPdf };

export type PagePreview = {
  url: string;
  /** Page size in points (viewport at scale 1): the boxes' coordinate space. */
  width: number;
  height: number;
};

/** Renders one page for the editor, sized for a column about `targetWidth` CSS px wide. */
export async function renderPagePreview(
  doc: PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 900,
): Promise<PagePreview> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const ratio = typeof window === "undefined" ? 1 : window.devicePixelRatio;
  const scale = Math.min((targetWidth * Math.max(ratio, 1)) / base.width, 4);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const { AnnotationMode } = await loadPdfJs();
  await page.render({ canvas, viewport, annotationMode: AnnotationMode.ENABLE }).promise;
  const blob = await canvasBlob(canvas, "image/jpeg", 0.9);
  releaseCanvas(canvas);
  page.cleanup();
  return {
    url: URL.createObjectURL(blob),
    width: base.width,
    height: base.height,
  };
}

export type SuggestedBoxes = {
  boxes: BoxesByPage;
  /** Characters of text the file has; next to none means a scan, which has nothing to search. */
  textLength: number;
};

/**
 * Boxes suggested from the document's own text (`suggest-boxes.ts`), one page
 * at a time with a yield between pages so the editor stays responsive. Runs on
 * this device; nothing is sent anywhere. Stops between pages once `signal`
 * aborts, so a document that left the editor doesn't keep the shared pdf.js
 * worker busy.
 */
export async function suggestDocumentBoxes(
  doc: PDFDocumentProxy,
  names: readonly RosterName[],
  signal?: AbortSignal,
): Promise<SuggestedBoxes> {
  const matchers = namePatterns(names);
  const boxes: BoxesByPage = {};
  let textLength = 0;
  for (let number = 1; number <= doc.numPages; number += 1) {
    signal?.throwIfAborted();
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const placed = await placedPageText(page, base);
    page.cleanup();
    for (const item of placed) textLength += item.str.trim().length;
    const found = suggestPageBoxes({ width: base.width, height: base.height, items: placed }, matchers);
    if (found.length > 0) boxes[number] = found;
    await yieldToBrowser();
  }
  return { boxes, textLength };
}

export type FlattenOptions = {
  /** Render resolution of the stored page images. */
  dpi?: number;
  /** JPEG quality, 0 to 1. */
  quality?: number;
  /** Redraw the text outside the boxes as an invisible, searchable layer. */
  keepText?: boolean;
};

/** Longest side, in pixels, of any stored page image. */
const MAX_PAGE_PIXELS = 4096;

/**
 * Flattens every page to an image with the boxes burned in, keeps the text
 * outside the boxes, and assembles a new PDF (`assemble.ts`). Pages are done
 * one at a time with a yield between them, so the editor stays responsive
 * while the previous document finishes in the background.
 */
export async function flattenPdf(
  doc: PDFDocumentProxy,
  boxes: BoxesByPage,
  { dpi = 150, quality = 0.82, keepText = true }: FlattenOptions = {},
): Promise<Uint8Array> {
  const { AnnotationMode } = await loadPdfJs();
  const pages: FlatPage[] = [];
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(
      dpi / 72,
      MAX_PAGE_PIXELS / Math.max(base.width, base.height),
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    // Form fields are drawn into the image too (pdf.js otherwise leaves them
    // to an HTML layer we don't have), so the flattened page shows what the
    // editor showed: a name typed into a field is visible to box, and gone
    // once boxed.
    await page.render({ canvas, viewport, annotationMode: AnnotationMode.ENABLE }).promise;

    const pageBoxes = boxes[number] ?? [];
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new MemberFacingError("This browser can't draw the redacted page.");

    const text = await redactRenderedPage(
      page,
      base,
      pageBoxes,
      scale,
      { width: canvas.width, height: canvas.height, ctx },
      keepText,
    );
    const jpeg = new Uint8Array(
      await (await canvasBlob(canvas, "image/jpeg", quality)).arrayBuffer(),
    );
    releaseCanvas(canvas);
    pages.push({ width: base.width, height: base.height, jpeg, text });
    page.cleanup();
    await yieldToBrowser();
  }
  return assembleFlatPdf(pages);
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Couldn't render the page.")),
      type,
      quality,
    ),
  );
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
