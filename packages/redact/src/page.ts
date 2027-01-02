import {
  coverDocument,
  pagePicture,
  pageToRead,
  photoToPdf,
  readDocument,
  type PdfDocument,
} from "./document";
import { leaveOutNames } from "./leave-out-names";
import { openingWords } from "./office-words";
import type { PageAsk, PageAsks, PageReader, PageSays } from "./page-asks";
import { namePatterns } from "./suggest-boxes";

/**
 * The phone's half of this package that needs a browser: a page of our own in
 * a WebView nobody sees (`apps/mobile/lib/backwork/reader.ts`). It is the PDF
 * viewer's page with this script in place of the viewer's, so both use one
 * copy of pdf.js, and its policy lets it fetch nothing.
 */
type Sources = { pdf: string; worker: string; wasm: Record<string, string> };
type PdfJs = typeof import("pdfjs-dist");

declare global {
  interface Window {
    __FRAPP_PDF_SOURCES__?: Sources;
    ReactNativeWebView?: { postMessage(data: string): void };
    frappReader?: PageReader;
  }
}

const SOURCES = window.__FRAPP_PDF_SOURCES__!;
delete window.__FRAPP_PDF_SOURCES__;

// pdf.js draws in frames, and a page nobody sees may be given none.
window.requestAnimationFrame = (draw) =>
  window.setTimeout(() => draw(performance.now()), 0);

const post = (said: PageSays) =>
  window.ReactNativeWebView?.postMessage(JSON.stringify(said));

/** Three bytes are four characters, so each part is base64 of its own. */
const PART_BYTES = 3 * 128 * 1024;
/** A page to look at, sharp at a little over twice a phone's width. */
const SHOWN = { longest: 2_400, quality: 0.8 };

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) {
    bytes[at] = binary.charCodeAt(at);
  }
  return bytes;
}

const base64Of = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const scriptUrl = (source: string) =>
  URL.createObjectURL(new Blob([source], { type: "text/javascript" }));

let loading: Promise<{
  pdfjs: PdfJs;
  worker: InstanceType<PdfJs["PDFWorker"]>;
}> | null = null;
const loadPdfJs = () =>
  (loading ??= (
    import(/* @vite-ignore */ scriptUrl(SOURCES.pdf)) as Promise<PdfJs>
  ).then((pdfjs) => ({
    pdfjs,
    worker: pdfjs.PDFWorker.create({
      port: new Worker(scriptUrl(SOURCES.worker), { type: "module" }),
    }),
  })));

/** pdf.js's decoders for scans, from the page itself. */
class InlineData {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const wasm = kind === "wasmUrl" ? SOURCES.wasm[filename] : undefined;
    if (!wasm) throw new Error(`Not carried: ${filename}`);
    return bytesOf(wasm);
  }
}

class CantOpen extends Error {}

const sent = new Map<string, Uint8Array<ArrayBuffer>[]>();
const open = new Map<string, PdfDocument>();
const stops = new Map<number, AbortController>();
const taken = new Map<number, () => void>();

/** The bytes sent for a file, in one piece and no longer held here. */
function take(file: string): Uint8Array<ArrayBuffer> {
  const parts = sent.get(file) ?? [];
  sent.delete(file);
  const bytes = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

const openOne = (file: string): PdfDocument => {
  const doc = open.get(file);
  if (!doc) throw new Error("The file isn't open");
  return doc;
};

const answers: {
  [K in PageAsk]: (
    ask: PageAsks[K]["ask"],
    at: { id: number; signal: AbortSignal },
  ) => Promise<PageAsks[K]["answer"]>;
} = {
  async open({ file, photo }) {
    const { pdfjs, worker } = await loadPdfJs();
    let doc: PdfDocument;
    try {
      const bytes = take(file);
      const task = pdfjs.getDocument({
        data: photo ? await photoToPdf(new Blob([bytes])) : bytes,
        worker,
        enableXfa: false,
        useWorkerFetch: false,
        BinaryDataFactory: InlineData,
      });
      // A file behind a password is never asked for it.
      task.onPassword = () => void task.destroy();
      doc = await task.promise;
    } catch (error) {
      throw new CantOpen(String(error));
    }
    open.set(file, doc);
    const sizes: PageAsks["open"]["answer"] = [];
    for (let number = 1; number <= doc.numPages; number += 1) {
      const page = await doc.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      sizes.push({ width, height });
      page.cleanup();
    }
    return sizes;
  },

  async read({ file, names, path, maxWords }, { signal }) {
    const read = await readDocument(openOne(file), namePatterns(names), {
      maxWords,
      signal,
    });
    return { ...read, path: leaveOutNames(path, names) };
  },

  async words({ file, extension, names, path, maxWords }) {
    return {
      words: leaveOutNames(
        openingWords(take(file), extension, maxWords),
        names,
      ),
      path: leaveOutNames(path, names),
    };
  },

  picture: ({ file, page }) => pageToRead(openOne(file), page),

  async show({ file, page }) {
    return base64Of((await pagePicture(openOne(file), page, SHOWN)).jpeg);
  },

  async cover({ file, boxes, smaller }, { id, signal }) {
    const pdf = await coverDocument(openOne(file), boxes, { smaller, signal });
    for (let at = 0; at < pdf.length; at += PART_BYTES) {
      signal.throwIfAborted();
      const part = pdf.slice(at, at + PART_BYTES);
      const next = new Promise<void>((resolve) => taken.set(id, resolve));
      post({ type: "part", id, part: await base64Of(new Blob([part])) });
      await next;
    }
    return null;
  },
};

window.frappReader = {
  bytes(file, part) {
    sent.set(file, [...(sent.get(file) ?? []), bytesOf(part)]);
  },
  ask(id, what, ask) {
    const stop = new AbortController();
    stops.set(id, stop);
    answers[what](ask, { id, signal: stop.signal })
      .then(
        (answer) => post({ type: "answer", id, answer }),
        (error: unknown) =>
          post({
            type: "failed",
            id,
            reason: String(error).slice(0, 200),
            cantOpen: error instanceof CantOpen,
          }),
      )
      .finally(() => {
        stops.delete(id);
        taken.delete(id);
      });
  },
  more: (id) => taken.get(id)?.(),
  stop(id) {
    stops.get(id)?.abort();
    taken.get(id)?.();
  },
  drop(file) {
    sent.delete(file);
    void open.get(file)?.loadingTask.destroy();
    open.delete(file);
  },
};
post({ type: "ready" });
