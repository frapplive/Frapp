import { useSyncExternalStore } from "react";
import { abortable } from "@repo/api-sdk/abort";
import type { PageAsk, PageAsks, PageSays } from "@repo/redact/page-asks";
import type { WebViewHandle } from "@/lib/webview";

/** The page went while it was being asked: its memory ran out, most often. */
export class PageLostError extends Error {
  override name = "PageLostError";
}

const GONE = "The page that reads files went away.";

/** A file no try will open. */
export class CantOpenError extends Error {
  override name = "CantOpenError";
}

type Waiting = {
  answer: (answer: unknown) => void;
  fail: (error: Error) => void;
  onPart?: (part: string) => Promise<void>;
  /** The parts heard so far, written one after another. */
  parts: Promise<void>;
};

type AskOptions = {
  signal?: AbortSignal;
  onPart?: (part: string) => Promise<void>;
};

/** A wait for the page to say it is ready. */
class Ready {
  resolve!: () => void;
  reject!: (error: Error) => void;
  readonly promise = new Promise<void>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });
}

/** A page that hasn't said it is ready by now never will. */
const READY_MS = 30_000;

/**
 * The phone's end of the hidden page that reads, draws and covers the files of
 * a Backwork upload (`packages/redact/src/page.ts`). React Native has no
 * canvas to do it on. The page is mounted only while it is wanted
 * (`frapp/resources/backwork-reader.tsx`), because it holds whole files.
 */
export class BackworkReader {
  /** The page that is mounted, by number, so a lost one is never reused. */
  private page: number | null = null;
  private pages = 0;
  private frame: WebViewHandle | null = null;
  private ready = new Ready();
  private asks = 0;
  private readonly waiting = new Map<number, Waiting>();
  private readonly listeners = new Set<() => void>();
  /** The page is gone, and every file it had open with it. */
  onGone: () => void = () => undefined;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getPage = (): number | null => this.page;

  readonly attach = (frame: WebViewHandle | null): void => {
    this.frame = frame;
  };

  /** What the page posted. */
  readonly hear = (data: string): void => {
    const said = JSON.parse(data) as PageSays;
    if (said.type === "ready") {
      this.ready.resolve();
      return;
    }
    const waiting = this.waiting.get(said.id);
    if (!waiting) return;
    if (said.type === "part") {
      waiting.parts = waiting.parts.then(async () => {
        await waiting.onPart?.(said.part);
        this.run(`more(${said.id})`);
      });
      waiting.parts.catch(waiting.fail);
      return;
    }
    if (said.type === "answer") waiting.answer(said.answer);
    else {
      waiting.fail(
        said.cantOpen
          ? new CantOpenError(said.reason)
          : new Error(`The page failed: ${said.reason}`),
      );
    }
  };

  /** Takes the page down, and with it whatever it held. */
  readonly leave = (): void => {
    if (this.page === null) return;
    this.page = null;
    const lost = new PageLostError(GONE);
    this.ready.promise.catch(() => undefined);
    this.ready.reject(lost);
    this.ready = new Ready();
    for (const { fail } of this.waiting.values()) fail(lost);
    this.onGone();
    this.changed();
  };

  /**
   * The page, mounted if it wasn't, once it is ready. Files are open on one
   * page alone, so every call below names the page it was begun on.
   */
  async open(): Promise<number> {
    if (this.page === null) {
      this.page = ++this.pages;
      this.changed();
    }
    const { page } = this;
    const late = setTimeout(() => {
      if (this.page === page) this.leave();
    }, READY_MS);
    try {
      await this.ready.promise;
    } finally {
      clearTimeout(late);
    }
    return page;
  }

  /** Gives it some of a file's bytes, in order, each base64 of its own. */
  async bytes(page: number, file: string, part: string): Promise<void> {
    this.still(page);
    this.run(`bytes(${JSON.stringify(file)},${JSON.stringify(part)})`);
    // Lets the bridge drain before the next part.
    await new Promise((done) => setTimeout(done, 0));
  }

  async ask<K extends PageAsk>(
    page: number,
    what: K,
    ask: PageAsks[K]["ask"],
    { signal, onPart }: AskOptions = {},
  ): Promise<PageAsks[K]["answer"]> {
    this.still(page);
    const id = ++this.asks;
    const answered = new Promise<unknown>((answer, fail) => {
      this.waiting.set(id, {
        answer,
        fail,
        onPart,
        parts: Promise.resolve(),
      });
    });
    this.run(`ask(${id},${JSON.stringify(what)},${JSON.stringify(ask)})`);
    try {
      return (await abortable(answered, signal)) as PageAsks[K]["answer"];
    } finally {
      this.waiting.delete(id);
      if (signal?.aborted) this.run(`stop(${id})`);
    }
  }

  drop(file: string): void {
    this.run(`drop(${JSON.stringify(file)})`);
  }

  private still(page: number): void {
    if (this.page !== page) throw new PageLostError(GONE);
  }

  private run(call: string): void {
    this.frame?.injectJavaScript(`window.frappReader.${call};true;`);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

/** One for the app: two would each hold pdf.js and a shelf of files. */
export const backworkReader = new BackworkReader();

/** The page to mount, or null while nothing needs one. */
export const useReaderPage = (): number | null =>
  useSyncExternalStore(backworkReader.subscribe, backworkReader.getPage);
