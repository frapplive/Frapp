import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { MessageChannel, Worker } from "node:worker_threads";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { FIRST_BYTES } from "@repo/hooks/file-pieces";
import { LANDSCAPE, PORTRAIT, pdfFile } from "@repo/hooks/test-pdf-file";
import { destroyPdf, openPdf, type OpenPdfOptions } from "./pdf";
import { filePieces } from "./pdf-pieces";

const require = createRequire(import.meta.url);
const { workerForPieces } =
  require("../../../../scripts/lib/pdfjs-worker.cjs") as typeof import("../../../../scripts/lib/pdfjs-worker.cjs");

const URL_NOW = "https://storage.test/file?token=1";
const NEXT_URL = "https://storage.test/file?token=2";
const CHANGED = "Mon, 28 Dec 2026 10:00:00 GMT";

/** Storage: what was asked of it, and what it answers. */
function storage(
  file: Buffer,
  {
    answer = () => undefined,
  }: {
    /** Answers in place of the file; undefined leaves it to answer. */
    answer?: (ask: {
      url: string;
      range: [number, number] | null;
      nth: number;
    }) => Response | Promise<Response | undefined> | undefined;
  } = {},
) {
  const asked: { url: string; range: [number, number] | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const range = /bytes=(\d+)-(\d+)/.exec(
      new Headers(init.headers).get("range") ?? "",
    );
    const ask = {
      url,
      range: range
        ? ([Number(range[1]), Number(range[2]) + 1] as [number, number])
        : null,
    };
    asked.push(ask);
    const other = await answer({ ...ask, nth: asked.length });
    init.signal?.throwIfAborted();
    if (other) return other;
    const bytes = new Uint8Array(
      ask.range ? file.subarray(...ask.range) : file,
    );
    // It arrives a little at a time, as it does over a connection.
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        if (sent >= bytes.length) return stream.close();
        stream.enqueue(bytes.slice(sent, sent + 60_000));
        sent += 60_000;
      },
    });
    return new Response(body, {
      status: ask.range ? 206 : 200,
      headers: {
        "content-length": String(bytes.length),
        "last-modified": CHANGED,
      },
    });
  });
  return asked;
}

function open(over: Partial<OpenPdfOptions> = {}) {
  const leaving = new AbortController();
  const options = {
    signal: leaving.signal,
    showing: () => false,
    freshUrl: vi.fn(async () => NEXT_URL),
    sized: vi.fn(),
    stuck: vi.fn(),
    failed: vi.fn(),
    ...over,
  };
  return { leaving, options, opening: openPdf(URL_NOW, options) };
}

/**
 * How web opens a PDF (#9236's pieces), with the real pdf.js and its patched
 * worker, and files made here.
 */
describe("opening a PDF", () => {
  let thread: Worker;
  beforeAll(() => {
    const source = workerForPieces(
      readFileSync(
        require.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
        "utf8",
      ),
    );
    const { port1, port2 } = new MessageChannel();
    thread = new Worker(
      `const { workerData } = require("node:worker_threads");
      // A browser says nothing of what pdf.js leaves behind on closing a file.
      process.on("unhandledRejection", () => undefined);
      import("data:text/javascript;base64," + workerData.source).then(
        ({ WorkerMessageHandler }) => {
          WorkerMessageHandler.initializeFromPort(workerData.port);
          workerData.port.start();
        },
      );`,
      {
        eval: true,
        workerData: {
          port: port2,
          source: Buffer.from(source).toString("base64"),
        },
        transferList: [port2],
      },
    );
    port1.start();
    // What the page's own `new Worker` gives it.
    globalThis.Worker = class {
      static [Symbol.hasInstance](port: unknown) {
        return port === port1;
      }
      constructor() {
        return port1;
      }
    } as unknown as typeof globalThis.Worker;
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await thread.terminate();
    Reflect.deleteProperty(globalThis, "Worker");
  });

  it("reads a small one in one trip", async () => {
    const file = pdfFile({ pages: 3, bytes: 0 });
    const asked = storage(file);
    const { opening, options } = open();
    const { doc, sizes, rest } = await opening;
    expect(sizes).toHaveLength(3);
    expect(rest).toBeNull();
    expect(asked).toEqual([{ url: URL_NOW, range: null }]);
    expect(options.sized).toHaveBeenCalledWith(file.length);
    await destroyPdf(doc);
  });

  it("opens a large one before its middle has come, then gives each page its own size", async () => {
    const file = pdfFile({
      pages: 24,
      bytes: 6e6,
      size: (page) => (page % 3 === 0 ? LANDSCAPE : PORTRAIT),
    });
    let come!: () => void;
    const middle = new Promise<undefined>((done) => {
      come = () => done(undefined);
    });
    storage(file, {
      answer: ({ range }) => {
        const at = (range?.[0] ?? 0) / file.length;
        return at > 0.4 && at < 0.8 ? middle : undefined;
      },
    });
    const { doc, sizes, rest } = await open().opening;
    expect(sizes).toHaveLength(24);
    expect(sizes[2]).toEqual({ width: 612, height: 792 });
    come();
    const all = await rest!();
    expect(all.doc).toBe(doc);
    expect(all.sizes[2]).toEqual({ width: 792, height: 612 });
    expect(all.sizes[3]).toEqual({ width: 612, height: 792 });
    await destroyPdf(doc);
  });

  it("opens again, whole, one whose list of pages is broken", async () => {
    storage(pdfFile({ pages: 24, bytes: 6e6, misplaced: 24 }));
    const { doc, rest } = await open().opening;
    const all = await rest!();
    expect(all.doc).not.toBe(doc);
    expect(all.sizes).toHaveLength(24);
    await destroyPdf(doc);
    await destroyPdf(all.doc);
  });

  it.each([
    ["no count of its pages", { count: "" }],
    ["a count no file has", { count: "/Count 3000000" }],
  ])("reads all of one with %s, which pdf.js then mends", async (_, broken) => {
    const asked = storage(pdfFile({ pages: 6, bytes: 1.2e6, ...broken }));
    const { doc, sizes, rest } = await open().opening;
    expect(sizes).toHaveLength(6);
    expect(rest).toBeNull();
    expect(asked.at(-1)?.range).toBeNull();
    await destroyPdf(doc);
  });

  it("asks for no more pieces of one it has gone on to read whole", async () => {
    const file = pdfFile({ pages: 6, bytes: 6e6, count: "/Count 3000000" });
    const asked = storage(file, {
      answer: ({ range }) => {
        const at = (range?.[0] ?? 0) / file.length;
        return at > 0.1 && at < 0.8
          ? new Response("", { status: 503 })
          : undefined;
      },
    });
    let showing = false;
    const { opening, options } = open({ showing: () => showing });
    const { doc, sizes } = await opening;
    showing = true;
    expect(sizes).toHaveLength(6);
    const by = asked.length;
    await new Promise((done) => setTimeout(done, 1_500));
    expect(asked).toHaveLength(by);
    expect(options.stuck).not.toHaveBeenCalled();
    await destroyPdf(doc);
  });

  it("says so when an open one is changed in storage before all of it is here", async () => {
    let come!: (answer: Response) => void;
    const middle = new Promise<Response>((done) => (come = done));
    const file = pdfFile({ pages: 24, bytes: 6e6 });
    storage(file, {
      answer: ({ range }) => {
        const at = (range?.[0] ?? 0) / file.length;
        return at > 0.4 && at < 0.5 ? middle : undefined;
      },
    });
    const { opening, options } = open({ showing: () => true });
    const { doc } = await opening;
    come(
      new Response("", {
        status: 206,
        headers: { "last-modified": "Tue, 29 Dec 2026 10:00:00 GMT" },
      }),
    );
    await vi.waitFor(() =>
      expect(options.failed).toHaveBeenCalledWith(
        expect.objectContaining({ name: "FileChanged" }),
      ),
    );
    await destroyPdf(doc);
  });

  it("reads all of one whose pieces are refused", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      storage(pdfFile({ pages: 24, bytes: 6e6 }), {
        answer: ({ range }) =>
          range ? new Response("", { status: 400 }) : undefined,
      });
      const { opening } = open();
      const timer = setInterval(() => vi.advanceTimersByTime(1_000), 5);
      const { doc, sizes, rest } = await opening;
      clearInterval(timer);
      expect(sizes).toHaveLength(24);
      expect(rest).toBeNull();
      await destroyPdf(doc);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says the file didn't come when none of it does", async () => {
    storage(Buffer.alloc(0), {
      answer: () => new Response("", { status: 500 }),
    });
    await expect(open().opening).rejects.toMatchObject({
      name: "FileDidntArrive",
    });
  });

  it("stops when the reader leaves, and the next file still opens", async () => {
    const never = new Promise<undefined>(() => undefined);
    storage(pdfFile({ pages: 24, bytes: 6e6 }), {
      answer: ({ range }) => (range ? never : undefined),
    });
    const { opening, leaving } = open();
    await new Promise((done) => setTimeout(done, 50));
    leaving.abort();
    await expect(opening).rejects.toBeDefined();
    storage(pdfFile({ pages: 2, bytes: 0 }));
    const { doc, sizes } = await open().opening;
    expect(sizes).toHaveLength(2);
    await destroyPdf(doc);
  });
});

describe("a piece of a file", () => {
  afterEach(() => vi.unstubAllGlobals());
  const file = Buffer.alloc(FIRST_BYTES * 3, 7);
  const pieces = (over: object = {}) => {
    const options = {
      url: URL_NOW,
      signal: new AbortController().signal,
      start: { total: file.length, modified: CHANGED },
      showing: () => true,
      freshUrl: vi.fn(async () => NEXT_URL),
      stuck: vi.fn(),
      wait: vi.fn(async () => undefined),
      ...over,
    };
    return { options, read: filePieces(options) };
  };

  it("is tried until it comes once a page is showing, and is said to be stuck once", async () => {
    storage(file, {
      answer: ({ nth }) =>
        nth <= 7 ? new Response("", { status: 503 }) : undefined,
    });
    const { read, options } = pieces();
    expect(await read(600_000, 700_000)).toHaveLength(100_000);
    expect(options.stuck).toHaveBeenCalledTimes(1);
    expect(options.freshUrl).not.toHaveBeenCalled();
  });

  it("fails on its second try while nothing is showing", async () => {
    const asked = storage(file, {
      answer: () => new Response("", { status: 503 }),
    });
    const { read } = pieces({ showing: () => false });
    await expect(read(600_000, 700_000)).rejects.toMatchObject({
      name: "FileDidntArrive",
    });
    expect(asked).toHaveLength(2);
  });

  it("goes on from a fresh link when its own is past its hour", async () => {
    const asked = storage(file, {
      answer: ({ url }) =>
        url === URL_NOW ? new Response("", { status: 400 }) : undefined,
    });
    const { read, options } = pieces();
    await Promise.all([read(600_000, 700_000), read(700_000, 800_000)]);
    expect(options.freshUrl).toHaveBeenCalledTimes(1);
    expect(asked.at(-1)?.url).toBe(NEXT_URL);
  });

  it("is never taken from another version of the file", async () => {
    storage(file, {
      answer: () =>
        new Response(new Uint8Array(100_000), {
          status: 206,
          headers: { "last-modified": "Tue, 29 Dec 2026 10:00:00 GMT" },
        }),
    });
    const { read } = pieces();
    await expect(read(600_000, 700_000)).rejects.toMatchObject({
      name: "FileChanged",
    });
  });

  it("is cut from the whole file when that is the answer, asked for once", async () => {
    const asked = storage(file, {
      answer: () =>
        new Response(new Uint8Array(file), {
          headers: { "last-modified": CHANGED },
        }),
    });
    const { read } = pieces();
    expect(await read(600_000, 700_000)).toHaveLength(100_000);
    expect(await read(700_000, 800_000)).toHaveLength(100_000);
    expect(asked).toHaveLength(1);
  });

  it("cut short on the way is asked for again", async () => {
    storage(file, {
      answer: ({ nth }) =>
        nth === 1
          ? new Response(new Uint8Array(10), {
              status: 206,
              headers: { "last-modified": CHANGED },
            })
          : undefined,
    });
    expect(await pieces().read(600_000, 700_000)).toHaveLength(100_000);
  });
});
