import { MAX_BACKWORK_NAME_PAGE_CHARS } from "@repo/validation";
import { PDFDocument } from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { assembleFlatPdf, type FlatPage } from "./assemble";
import { placedPageText, redactRenderedPage } from "./flatten-page";
import type { BoxesByPage, FoundBox } from "./geometry";
import {
  pageLines,
  suggestPageBoxes,
  type NameMatcher,
} from "./suggest-boxes";
import { textOutsideBoxes } from "./text-layer";

/**
 * One PDF on the uploader's device: reading it, drawing a page of it, and
 * making the covered copy. pdf.js is handed in, because web and the phone's
 * page each load it their own way.
 */
export type PdfDocument = PDFDocumentProxy;

/** What a file is, as far as its own text says. */
export type DocumentRead = {
  /** Each page's size in page units, and how many characters of text it has. */
  pages: { width: number; height: number; chars: number }[];
  /** Where names are, by page. */
  found: Record<number, FoundBox[]>;
  /** The words it opens with, without the ones under a box. */
  words: string;
};

/** Pages the opening words are taken from. */
const OPENING_PAGES = 3;

export async function readDocument(
  doc: PdfDocument,
  names: readonly NameMatcher[],
  { maxWords, signal }: { maxWords: number; signal?: AbortSignal },
): Promise<DocumentRead> {
  const read: DocumentRead = { pages: [], found: {}, words: "" };
  for (let number = 1; number <= doc.numPages; number += 1) {
    signal?.throwIfAborted();
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const { width, height } = base;
    const placed = await placedPageText(page, base);
    page.cleanup();
    const boxes = suggestPageBoxes({ width, height, items: placed }, names);
    if (boxes.length > 0) read.found[number] = boxes;
    read.pages.push({
      width,
      height,
      chars: placed.reduce((sum, item) => sum + item.str.trim().length, 0),
    });
    if (number <= OPENING_PAGES && read.words.length < maxWords) {
      const lines = pageLines(textOutsideBoxes(placed, boxes));
      read.words = [read.words, ...lines]
        .filter(Boolean)
        .join("\n")
        .slice(0, maxWords);
    }
    await yieldToPage();
  }
  return read;
}

/** A page as a JPEG no larger than asked. */
export type PagePicture = {
  jpeg: Blob;
  /** The picture's size in pixels. */
  width: number;
  height: number;
  /** The page's own size in page units, which boxes are measured in. */
  page: { width: number; height: number };
};

/** Form fields are drawn into the picture, so a name typed in one is seen. */
const ANNOTATIONS_ENABLED = 1;

/**
 * Draws one page `scale` times its size, and no longer than `longest` pixels
 * a side. The same drawing shows it, covers it and is read for names.
 */
async function drawPage(
  doc: PdfDocument,
  number: number,
  scaleFor: (page: { width: number; height: number }) => number,
) {
  const page = await doc.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const scale = scaleFor(base);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No canvas to draw the page on");
  await page.render({
    canvas,
    viewport,
    annotationMode: ANNOTATIONS_ENABLED,
  }).promise;
  return { page, base, scale, canvas, ctx };
}

export async function pagePicture(
  doc: PdfDocument,
  number: number,
  { longest, quality }: { longest: number; quality: number },
): Promise<PagePicture> {
  const { page, base, canvas } = await drawPage(
    doc,
    number,
    ({ width, height }) => longest / Math.max(width, height),
  );
  const { width, height } = canvas;
  const jpeg = await jpegOf(canvas, quality);
  page.cleanup();
  return {
    jpeg,
    width,
    height,
    page: { width: base.width, height: base.height },
  };
}

/** Sharp enough to read handwriting, and no larger than the AI looks at. */
const NAME_PAGE_PIXELS = 1_568;
const NAME_PAGE_QUALITIES = [0.75, 0.5, 0.3];

/** A page to be read for names: a base64 JPEG no longer than the API takes. */
export async function pageToRead(
  doc: PdfDocument,
  number: number,
): Promise<{ image: string; width: number; height: number }> {
  for (const quality of NAME_PAGE_QUALITIES) {
    const { jpeg, width, height } = await pagePicture(doc, number, {
      longest: NAME_PAGE_PIXELS,
      quality,
    });
    // Three bytes are four characters.
    if (jpeg.size * (4 / 3) + 4 <= MAX_BACKWORK_NAME_PAGE_CHARS) {
      return { image: await base64Of(jpeg), width, height };
    }
  }
  throw new Error("The page is too large to read");
}

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 0x8000) {
    parts.push(String.fromCharCode(...bytes.subarray(at, at + 0x8000)));
  }
  return btoa(parts.join(""));
}

/** Longest side, in pixels, of any page in a covered copy. */
const MAX_PAGE_PIXELS = 4096;

/** How a covered copy is drawn: as it should be, and smaller for one over the cap. */
const COPY = { dpi: 150, quality: 0.82 };
const SMALLER_COPY = { dpi: 110, quality: 0.7 };

/**
 * A new PDF of every page as a picture, with the boxes burned in and the text
 * outside them kept for search (`assemble.ts`). One page at a time with a
 * pause between them, so the screen stays usable meanwhile.
 */
export async function coverDocument(
  doc: PdfDocument,
  boxes: BoxesByPage,
  { smaller = false, signal }: { smaller?: boolean; signal?: AbortSignal } = {},
): Promise<Uint8Array> {
  const { dpi, quality } = smaller ? SMALLER_COPY : COPY;
  const pages: FlatPage[] = [];
  for (let number = 1; number <= doc.numPages; number += 1) {
    signal?.throwIfAborted();
    const { page, base, scale, canvas, ctx } = await drawPage(
      doc,
      number,
      ({ width, height }) =>
        Math.min(dpi / 72, MAX_PAGE_PIXELS / Math.max(width, height)),
    );
    const text = await redactRenderedPage(
      page,
      base,
      boxes[number] ?? [],
      scale,
      { width: canvas.width, height: canvas.height, ctx },
    );
    const jpeg = await jpegOf(canvas, quality);
    page.cleanup();
    pages.push({
      width: base.width,
      height: base.height,
      jpeg: new Uint8Array(await jpeg.arrayBuffer()),
      text,
    });
    await yieldToPage();
  }
  return assembleFlatPdf(pages);
}

/** A photo's longest side as a page, in page units, and as pixels kept. */
const PHOTO_PAGE = 792;
const PHOTO_PIXELS = 2400;

/** A photo of paper as a one-page PDF, turned the way it was taken. */
export async function photoToPdf(photo: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(photo);
  const longest = Math.max(bitmap.width, bitmap.height);
  const pixels = Math.min(1, PHOTO_PIXELS / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * pixels));
  canvas.height = Math.max(1, Math.round(bitmap.height * pixels));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas to draw the photo on");
  // A see-through PNG on paper, not on JPEG's black.
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const size = {
    width: (bitmap.width / longest) * PHOTO_PAGE,
    height: (bitmap.height / longest) * PHOTO_PAGE,
  };
  bitmap.close();
  const jpeg = await jpegOf(canvas, 0.85);
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([size.width, size.height]);
  page.drawImage(await pdf.embedJpg(await jpeg.arrayBuffer()), {
    x: 0,
    y: 0,
    ...size,
  });
  return pdf.save({ useObjectStreams: false });
}

async function jpegOf(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/jpeg", quality),
  );
  // Safari keeps a canvas's memory until it is shrunk.
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error("The page couldn't be drawn");
  return blob;
}

const yieldToPage = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0));
