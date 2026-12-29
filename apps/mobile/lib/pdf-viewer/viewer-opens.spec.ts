import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MOBILE = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);
/** The root's, as Vitest's own `jsdom` environment is; it carries no types. */
const { JSDOM } = require("jsdom") as {
  JSDOM: new (
    html: string,
    options: object,
  ) => { window: Window & typeof globalThis };
};
const { workerForPieces } = require(
  path.join(MOBILE, "scripts/build-pdf-viewer.cjs"),
) as { workerForPieces: (worker: string) => string };

const FIRST = 512 * 1024;
const PORTRAIT = [612, 792] as const;
const LANDSCAPE = [792, 612] as const;

/**
 * How the viewer page opens a file (#9236): the page itself
 * (`scripts/pdf-viewer/page.js`) and web's pdf.js with its patched worker,
 * asked for pieces of files made here. Node draws no canvas, so what these
 * hold is what the page asks the app for, tells it, and lays out.
 */
describe("the PDF viewer page opening a file", () => {
  let pdfjs: Record<string, unknown>;
  let folder: string;
  const windows: Window[] = [];

  beforeAll(async () => {
    const legacy = path.join(
      path.dirname(
        createRequire(path.join(MOBILE, "../web/package.json")).resolve(
          "pdfjs-dist/package.json",
        ),
      ),
      "legacy/build",
    );
    folder = mkdtempSync(path.join(tmpdir(), "pdf-viewer-"));
    const worker = path.join(folder, "worker.mjs");
    writeFileSync(
      worker,
      workerForPieces(
        readFileSync(path.join(legacy, "pdf.worker.min.mjs"), "utf8"),
      ),
    );
    const at = (file: string) => pathToFileURL(file).href;
    // pdf.js runs this one in place of a thread of its own.
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = await import(
      /* @vite-ignore */ at(worker)
    );
    const real = (await import(
      /* @vite-ignore */ at(path.join(legacy, "pdf.min.mjs"))
    )) as Record<string, unknown> & {
      PDFWorker: new () => unknown;
    };
    pdfjs = { ...real, PDFWorker: { create: () => new real.PDFWorker() } };
  });
  afterAll(() => {
    delete (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker;
    rmSync(folder, { recursive: true, force: true });
    windows.forEach((window) => window.close());
  });

  /** Opens `file` as the app does, until the page says how that went. */
  async function open(
    file: Buffer,
    /** What of the file comes back for a piece the page asked for. */
    answer = (begin: number, end: number) => [begin, end] as const,
  ) {
    const { window } = new JSDOM('<main id="pages"></main>', {
      pretendToBeVisual: true,
      runScripts: "outside-only",
    });
    windows.push(window);
    const asked: number[][] = [];
    const said: { type: string; pages?: number; reason?: string }[] = [];
    const page = window as unknown as {
      frappPdf: {
        chunk: (begin: number, part: string) => void;
        end: (begin: number, total: number) => void;
      };
    };
    const give = (begin: number, end: number) =>
      setTimeout(() => {
        const bytes = file.subarray(begin, end).toString("base64");
        page.frappPdf.chunk(begin, bytes.slice(0, 40_000));
        page.frappPdf.chunk(begin, bytes.slice(40_000));
        page.frappPdf.end(begin, file.length);
      });
    const over = new Promise<(typeof said)[number]>((done) => {
      Object.assign(window, {
        __FRAPP_PDF_SOURCES__: { pdf: "", worker: "", wasm: {} },
        // What the page hands pdf.js has to be of the realm pdf.js runs in.
        Promise,
        Uint8Array,
        importPdfJs: async () => pdfjs,
        Worker: class {},
        IntersectionObserver: class {
          observe() {}
          disconnect() {}
        },
        ReactNativeWebView: {
          postMessage(data: string) {
            const message = JSON.parse(data);
            said.push(message);
            if (message.type === "ready") give(0, FIRST);
            if (message.type === "range") {
              asked.push([message.begin, message.end]);
              give(...answer(message.begin, message.end));
            }
            if (message.type === "pages" || message.type === "error") {
              done(message);
            }
          },
        },
      });
      window.URL.createObjectURL = () => "blob:";
      window.eval(
        readFileSync(
          path.join(MOBILE, "scripts/pdf-viewer/page.js"),
          "utf8",
        ).replace("import(blobUrl", "importPdfJs(blobUrl"),
      );
    });
    const shapes = () =>
      [...window.document.querySelectorAll<HTMLElement>(".page")].map(
        (box) => box.style.aspectRatio,
      );
    return { ended: await over, asked, shapes };
  }

  it("opens a small file from the first piece, asking for nothing more", async () => {
    const { ended, asked, shapes } = await open(pdf({ pages: 3, bytes: 0 }));
    expect(ended).toEqual({ type: "pages", pages: 3 });
    expect(asked).toEqual([]);
    expect(shapes()).toEqual(["612 / 792", "612 / 792", "612 / 792"]);
  });

  it("shows a long file before most of it has come, then gives each page its own size", async () => {
    const file = pdf({
      pages: 24,
      bytes: 6e6,
      size: (page) => (page === 20 ? LANDSCAPE : PORTRAIT),
    });
    let come = FIRST;
    const { ended, shapes } = await open(file, (begin, end) => {
      come += end - begin;
      return [begin, end];
    });
    expect(come).toBeLessThan(file.length / 2);
    expect(ended).toEqual({ type: "pages", pages: 24 });
    await expect.poll(() => shapes()[19]).toBe("792 / 612");
    expect(shapes()[18]).toBe("612 / 792");
  });

  it.each([
    ["no count of its pages", { count: "" }],
    ["a count that isn't a number", { count: "/Count /X" }],
    ["a count no file has", { count: "/Count 3000000" }],
  ])(
    "asks for all of a file with %s, which pdf.js then mends",
    async (_, broken) => {
      const file = pdf({ pages: 6, bytes: 1.2e6, ...broken });
      const { ended, asked } = await open(file);
      expect(ended).toEqual({ type: "pages", pages: 6 });
      expect(asked.at(-1)).toEqual([0, file.length]);
    },
  );

  it("drops the pages a file only says it has, once it is all here", async () => {
    const { ended, shapes } = await open(
      pdf({ pages: 6, bytes: 1.2e6, count: "/Count 9" }),
    );
    expect(ended).toEqual({ type: "pages", pages: 9 });
    await expect.poll(() => shapes().length).toBe(6);
  });

  it("takes the whole file as the answer for one piece of it", async () => {
    const file = pdf({ pages: 24, bytes: 6e6 });
    const { ended, asked, shapes } = await open(file, () => [0, file.length]);
    expect(ended).toEqual({ type: "pages", pages: 24 });
    expect(asked.length).toBeGreaterThan(0);
    expect(shapes()).toHaveLength(24);
  });

  it("says it can't open what isn't a PDF, whole or in pieces", async () => {
    for (const bytes of [1_000, FIRST + 1_000]) {
      const { ended } = await open(Buffer.alloc(bytes, "not a PDF "));
      expect(ended).toEqual({ type: "error", reason: "InvalidPDFException" });
    }
  });
});

/**
 * A PDF of `pages` pages, with `bytes` of filling between them as a scan has
 * its pictures, whose list of pages ends in `count`.
 */
function pdf({
  pages,
  bytes,
  count = `/Count ${pages}`,
  size = () => PORTRAIT,
}: {
  pages: number;
  bytes: number;
  count?: string;
  size?: (page: number) => readonly [number, number];
}): Buffer {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", ""];
  const kids: string[] = [];
  const filling = `%${"x".repeat(Math.floor(bytes / pages))}\n`;
  for (let page = 1; page <= pages; page += 1) {
    const box = size(page).join(" ");
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${box}]/Contents ${objects.length + 2} 0 R>>`,
      `<</Length ${filling.length}>>stream\n${filling}\nendstream`,
    );
    kids.push(`${objects.length - 1} 0 R`);
  }
  objects[1] = `<</Type/Pages/Kids[${kids.join(" ")}]${count}>>`;
  let text = "%PDF-1.4\n";
  const places = objects.map((object, at) => {
    const place = text.length;
    text += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const table = text.length;
  const all = objects.length + 1;
  text += `xref\n0 ${all}\n0000000000 65535 f \n${places.join("")}`;
  text += `trailer<</Size ${all}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(text, "latin1");
}
