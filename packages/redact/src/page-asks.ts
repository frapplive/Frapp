import type { BoxesByPage, FoundBox } from "./geometry";

/**
 * What the phone asks of the hidden page that reads its files (`page.ts`),
 * and what comes back. `file` is the phone's own name for a file it has sent.
 */
export type PageSize = { width: number; height: number };

type Sorted = {
  /** The chapter's names, to cover on it and keep out of what it says. */
  names: readonly string[];
  /** Its folders and name, as they were on the phone. */
  path: string;
  maxWords: number;
};

export type PageAsks = {
  /** Opens the file whose bytes were just sent, a photo as a page of its own. */
  open: { ask: { file: string; photo: boolean }; answer: PageSize[] };
  read: {
    ask: { file: string } & Sorted;
    answer: {
      pages: (PageSize & { chars: number })[];
      found: Record<number, FoundBox[]>;
      words: string;
      path: string;
    };
  };
  /** What a file with no pages opens with, and then its bytes are let go. */
  words: {
    ask: { file: string; extension: string } & Sorted;
    answer: { words: string; path: string };
  };
  /** A page as the upload AI takes it. */
  picture: {
    ask: { file: string; page: number };
    answer: { image: string } & PageSize;
  };
  /** A page to look at: a base64 JPEG, sharp enough to zoom. */
  show: { ask: { file: string; page: number }; answer: string };
  /** The covered PDF, which comes in parts (`PageSays`) before the answer. */
  cover: {
    ask: { file: string; boxes: BoxesByPage; smaller: boolean };
    answer: null;
  };
};
export type PageAsk = keyof PageAsks;

/** What the page posts back, as JSON. */
export type PageSays =
  | { type: "ready" }
  /** Base64 of its own, so parts can be written one after another. */
  | { type: "part"; id: number; part: string }
  | { type: "answer"; id: number; answer: unknown }
  /** `cantOpen` is a file no try will open. */
  | { type: "failed"; id: number; reason: string; cantOpen: boolean };

/** What the phone calls, in the scripts it runs on the page. */
export type PageReader = {
  /** Some of a file's bytes, in order, as base64 of its own. */
  bytes(file: string, part: string): void;
  ask<K extends PageAsk>(id: number, what: K, ask: PageAsks[K]["ask"]): void;
  /** The last part was taken: send the next. */
  more(id: number): void;
  stop(id: number): void;
  /** Done with a file, open or only sent. */
  drop(file: string): void;
};
