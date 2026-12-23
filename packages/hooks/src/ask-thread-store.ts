import {
  askHistoryTitle,
  type AskAttachedKind,
  type AskHistoryMade,
} from "@repo/validation";
import type { AskExchange, AskThreadTurns } from "./use-ask";

/**
 * The threads a member has open with Frapp while the app runs (#8548;
 * `spec/behavior/ai.md` § Threads), outside React's render path. Each holds
 * its own turns, its own request, its unsent words and where it was scrolled
 * to, so moving between threads drops nothing. The saved ones are also on the
 * server; `ask-threads.ts` reads those and joins the two.
 *
 * A thread is named by a key made on the device, because a new one has no id
 * until the server keeps its first question. The key is no part of a thread's
 * words, so a route can hold it.
 */

/** The record a thread was started from: its first chip. */
export interface AskThreadFrom {
  kind: AskAttachedKind;
  id: string;
}

export interface AskThreadStart {
  from?: AskThreadFrom | null;
  /** Words to put in its field, not sent (Search's last row). */
  words?: string;
}

/** Where a thread was scrolled to. */
export interface AskThreadPlace {
  top: number;
  /** It was at its newest turn, so it opens at whatever is newest then. */
  atEnd: boolean;
}

/**
 * Whether a thread's turns are on hand: `loading` while the server reads it
 * back, `failed` when that read failed, `gone` when it was deleted elsewhere.
 */
export type AskThreadReading = "ready" | "loading" | "failed" | "gone";

/** One thread as a list draws it. */
export interface AskThreadRow {
  key: string;
  /** Null until the server keeps its first question. */
  conversationId: string | null;
  /** The member's own words, so never a press name, toast or property. */
  title: string;
  updatedAt: string;
  questions: number;
  made: AskHistoryMade[];
}

/** A thread asked in since the app started, with what places it in a list. */
export interface AskHeldThread extends AskThreadRow {
  /** A question in it is being answered. */
  working: boolean;
  /** When the server last kept a turn of it (ms), or null for never. */
  savedAt: number | null;
}

/** What a screen draws of one thread. A new object only when it changes. */
export interface AskThreadState {
  exchanges: AskExchange[];
  conversationId: string | null;
  /** Its name, or null while it is blank. */
  title: string | null;
  from: AskThreadFrom | null;
  reading: AskThreadReading;
}

/** A kept chat to fill a thread with, once the server has read it back. */
export interface AskThreadKept {
  id: string;
  title: string;
  exchanges: AskExchange[];
}

const BLANK: AskThreadState = {
  exchanges: [],
  conversationId: null,
  title: null,
  from: null,
  reading: "ready",
};

interface Thread {
  key: string;
  state: AskThreadState;
  draft: string;
  place: AskThreadPlace | null;
  askedAt: number;
  savedAt: number | null;
  /** The question being answered. */
  asking: AbortController | null;
  /** The read that fills it. */
  opening: AbortController | null;
}

// A key names one thread for as long as the app runs, in any store.
const run = Date.now().toString(36);
let nextKey = 0;
const newKey = () => `thread-${run}-${(nextKey += 1)}`;

const isLive = (exchange: AskExchange) => !exchange.kept;
const isWorking = (exchange: AskExchange) => exchange.phase === "working";

export type AskThreadStore = ReturnType<typeof createAskThreadStore>;

export function createAskThreadStore() {
  const threads = new Map<string, Thread>();
  /** Each kept chat's key, so its row and its screen name one thread. */
  const keys = new Map<string, string>();
  /** Keys whose thread was dropped: a screen closing after can't revive one. */
  const dropped = new Set<string>();
  /** The one thread nothing has been asked in yet, which New thread reuses. */
  let blank: string | null = null;

  let held: readonly AskHeldThread[] = [];
  let channelTurns: readonly AskExchange[] = [];
  let busyChannels: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();

  const add = (key: string, state: Partial<AskThreadState> = {}): Thread => {
    const thread: Thread = {
      key,
      state: { ...BLANK, ...state },
      draft: "",
      place: null,
      askedAt: 0,
      savedAt: null,
      asking: null,
      opening: null,
    };
    threads.set(key, thread);
    dropped.delete(key);
    return thread;
  };

  const set = (thread: Thread, change: Partial<AskThreadState>) => {
    thread.state = { ...thread.state, ...change };
  };

  const drop = (thread: Thread) => {
    thread.asking?.abort();
    thread.opening?.abort();
    threads.delete(thread.key);
    dropped.add(thread.key);
    if (blank === thread.key) blank = null;
    for (const [id, key] of keys) if (key === thread.key) keys.delete(id);
  };

  /** The thread a channel builds on: see `channelThread` below. */
  const channelThread = (channelId: string): Thread | null => {
    let newest: { thread: Thread; at: number } | null = null;
    for (const thread of threads.values()) {
      for (const { origin } of thread.state.exchanges) {
        if (origin?.channelId !== channelId || origin.dismissed) continue;
        const at = Date.parse(origin.at);
        if (!newest || at >= newest.at) newest = { thread, at };
      }
    }
    return newest?.thread ?? null;
  };

  // What lists and channels read is worked out here, once for each change,
  // and keeps its identity while it says the same: an answer streaming in
  // changes a thread many times a second, and no list draws its words.
  const changed = () => {
    const nextHeld = [...threads.values()]
      .filter((thread) => thread.state.exchanges.some(isLive))
      .sort((a, b) => b.askedAt - a.askedAt)
      .map((thread): AskHeldThread => {
        const { exchanges, conversationId, title } = thread.state;
        const next = {
          key: thread.key,
          conversationId,
          title: title ?? "",
          updatedAt: new Date(thread.askedAt).toISOString(),
          questions: exchanges.length,
          made: [],
          working: exchanges.some(isWorking),
          savedAt: thread.savedAt,
        };
        const was = held.find(({ key }) => key === thread.key);
        return was && sameHeld(was, next) ? was : next;
      });
    if (!sameItems(held, nextHeld)) held = nextHeld;

    const nextTurns = [...threads.values()]
      .flatMap((thread) => thread.state.exchanges)
      .filter((exchange) => exchange.origin)
      .sort((a, b) => Date.parse(a.origin!.at) - Date.parse(b.origin!.at));
    if (!sameItems(channelTurns, nextTurns)) channelTurns = nextTurns;

    const nextBusy = [
      ...new Set(nextTurns.map((turn) => turn.origin!.channelId)),
    ].filter((id) => channelThread(id)?.state.exchanges.some(isWorking));
    if (
      nextBusy.length !== busyChannels.size ||
      nextBusy.some((id) => !busyChannels.has(id))
    ) {
      busyChannels = new Set(nextBusy);
    }

    for (const listener of [...listeners]) listener();
  };

  const keyFor = (conversationId: string): string => {
    const known = keys.get(conversationId);
    if (known) return known;
    const key = newKey();
    keys.set(conversationId, key);
    return key;
  };

  /** Starts the read that fills a thread, over any turns it held. */
  const beginOpening = (thread: Thread) => {
    thread.opening?.abort();
    thread.opening = new AbortController();
    set(thread, { exchanges: [], reading: "loading" });
    changed();
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** One thread. A key nothing was asked under reads as a blank thread. */
    get: (key: string): AskThreadState => threads.get(key)?.state ?? BLANK,

    /** The threads asked in since the app started, newest asked first. */
    held: () => held,

    /** Every thread's turns asked from a channel, oldest first. */
    channelTurns: () => channelTurns,

    /**
     * The channels whose thread is answering: a question typed there waits.
     * Another channel's, and Ask's own screens', do not.
     */
    busyChannels: () => busyChannels,

    /** The key a kept chat goes by. */
    keyFor,

    /**
     * Starts a thread and answers its key. With no words it is the blank one
     * already held, its draft with it, so pressing New thread again piles up
     * nothing.
     */
    start: ({ from = null, words = "" }: AskThreadStart = {}): string => {
      const waiting = blank ? threads.get(blank) : undefined;
      if (waiting && !words.trim()) {
        if (!sameFrom(waiting.state.from, from)) {
          set(waiting, { from });
          changed();
        }
        return waiting.key;
      }
      if (waiting) drop(waiting);
      const thread = add(newKey(), { from });
      thread.draft = words;
      blank = thread.key;
      return thread.key;
    },

    /**
     * The key of the thread a channel's next question goes into: the one
     * holding the newest turn still shown there, so what the member sees is
     * what the question builds on (#8548). Worked out from the turns, not
     * remembered. With none shown it is a new thread, never the blank one a
     * member may have words waiting in.
     */
    forChannel: (channelId: string, from: AskThreadFrom | null): string =>
      (channelThread(channelId) ?? add(newKey(), { from })).key,

    /**
     * Opens a row's thread and answers its key at once. A thread asked in
     * since the app started is shown as it was left. Any other is read from
     * the server again, because opening checks each answer against what the
     * member can still see: `opening` says which read that is.
     */
    open: ({
      key: rowKey,
      conversationId,
      title,
    }: Pick<AskThreadRow, "key" | "conversationId" | "title">): string => {
      if (!conversationId) return rowKey;
      const key = keyFor(conversationId);
      const thread = threads.get(key) ?? add(key);
      if (thread.opening || thread.state.exchanges.some(isLive)) return key;
      set(thread, { conversationId, title });
      beginOpening(thread);
      return key;
    },

    /** Reads a thread again after the read that failed. */
    openAgain: (key: string) => {
      const thread = threads.get(key);
      if (thread?.state.reading === "failed") beginOpening(thread);
    },

    /** The read a thread is waiting on, and the chat it reads. */
    opening: (
      key: string,
    ): { conversationId: string; abort: AbortController } | null => {
      const thread = threads.get(key);
      return thread?.opening && thread.state.conversationId
        ? {
            conversationId: thread.state.conversationId,
            abort: thread.opening,
          }
        : null;
    },

    /**
     * Ends a read with the chat, or with why there is none. It changes only
     * the thread it was for, and nothing once another read took its place.
     */
    opened: (
      key: string,
      abort: AbortController,
      result: AskThreadKept | "failed" | "gone",
    ) => {
      const thread = threads.get(key);
      if (!thread || thread.opening !== abort) return;
      thread.opening = null;
      set(
        thread,
        typeof result === "string"
          ? { reading: result }
          : {
              exchanges: result.exchanges,
              title: result.title,
              reading: "ready",
            },
      );
      changed();
    },

    /** One thread as a question asked in it uses it. Made if it is not held. */
    turnsOf: (key: string): AskThreadTurns => {
      // Held here, so a question outlives its thread being dropped without
      // writing to one that took its key.
      const thread = threads.get(key) ?? add(key);
      return {
        read: () => thread.state,
        write: (change) => {
          const exchanges = change(thread.state.exchanges);
          const first = exchanges[0];
          set(thread, {
            exchanges,
            title:
              thread.state.title ??
              (first ? askHistoryTitle(first.question) : null),
          });
          changed();
        },
        begin: () => {
          if (thread.asking || thread.state.reading !== "ready") return null;
          if (blank === thread.key) blank = null;
          thread.asking = new AbortController();
          thread.askedAt = Date.now();
          return thread.asking;
        },
        end: (abort) => {
          if (thread.asking === abort) thread.asking = null;
        },
        keep: ({ id, title }) => {
          const was = thread.state.conversationId;
          if (was && was !== id) keys.delete(was);
          keys.set(id, thread.key);
          thread.savedAt = Date.now();
          set(thread, { conversationId: id, title });
          changed();
        },
      };
    },

    /** The key of the thread a turn is in, or null for none. */
    withTurn: (exchangeId: string): string | null => {
      for (const thread of threads.values()) {
        if (thread.state.exchanges.some(({ id }) => id === exchangeId)) {
          return thread.key;
        }
      }
      return null;
    },

    /** Changes one turn, whichever thread it is in. */
    patchTurn: (
      exchangeId: string,
      change: (turn: AskExchange) => AskExchange,
    ) => {
      for (const thread of threads.values()) {
        const { exchanges } = thread.state;
        if (!exchanges.some(({ id }) => id === exchangeId)) continue;
        set(thread, {
          exchanges: exchanges.map((turn) =>
            turn.id === exchangeId ? change(turn) : turn,
          ),
        });
        changed();
        return;
      }
    },

    draft: (key: string): string => threads.get(key)?.draft ?? "",

    keepDraft: (key: string, words: string) => {
      const thread =
        threads.get(key) ?? (words && !dropped.has(key) ? add(key) : null);
      if (thread) thread.draft = words;
    },

    place: (key: string): AskThreadPlace | null =>
      threads.get(key)?.place ?? null,

    keepPlace: (key: string, place: AskThreadPlace) => {
      const thread = threads.get(key);
      if (thread) thread.place = place;
    },

    /** Drops a thread deleted on the server, and stops its question. */
    forget: (conversationId: string) => {
      const key = keys.get(conversationId);
      const thread = key ? threads.get(key) : undefined;
      if (!thread) return;
      drop(thread);
      changed();
    },

    /**
     * Drops every thread anything was asked in, kept yet or not: the member
     * deleted them all. One with only unsent words stays.
     */
    forgetSaved: () => {
      const asked = [...threads.values()].filter(
        ({ state }) => state.conversationId || state.exchanges.length > 0,
      );
      if (asked.length === 0) return;
      asked.forEach(drop);
      changed();
    },

    /** Names a kept thread as the member just renamed it. */
    rename: (conversationId: string, title: string) => {
      const key = keys.get(conversationId);
      const thread = key ? threads.get(key) : undefined;
      if (!thread) return;
      set(thread, { title });
      changed();
    },

    /** Stops every question and read: nothing is left to show them. */
    stopAll: () => {
      for (const thread of threads.values()) {
        thread.asking?.abort();
        thread.opening?.abort();
      }
    },
  };
}

function sameFrom(a: AskThreadFrom | null, b: AskThreadFrom | null): boolean {
  return a?.kind === b?.kind && a?.id === b?.id;
}

function sameHeld(a: AskHeldThread, b: AskHeldThread): boolean {
  return (
    a.key === b.key &&
    a.conversationId === b.conversationId &&
    a.title === b.title &&
    a.updatedAt === b.updatedAt &&
    a.questions === b.questions &&
    a.working === b.working &&
    a.savedAt === b.savedAt
  );
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}
