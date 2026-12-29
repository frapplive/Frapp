import {
  askHistoryTitle,
  type AskAttachedKind,
  type AskHistoryMade,
} from "@repo/validation";
import { createAskFieldStore, type AskFieldStore } from "./ask-attach";
import {
  askTurnStopped,
  isAnswered,
  type AskExchange,
  type AskThreadTurns,
} from "./use-ask";

/**
 * The threads a member has open with Frapp while the app runs (#8548;
 * `spec/behavior/ai.md` § Threads), outside React's render path. Each holds
 * its own turns, its own request, its unsent words with what is attached to
 * them, and where it was scrolled to, so moving between threads drops
 * nothing. The saved ones are also on the server; `ask-threads.ts` reads
 * those and joins the two.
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
  /** Words to put in its field, not sent (web's Search, its last row). */
  words?: string;
  /** Asked as its screen opens, never in its field (the phone's bar, #9140). */
  question?: AskFirstQuestion;
}

/** A question asked before its thread had a screen. */
export interface AskFirstQuestion {
  words: string;
  /** One of Frapp's suggestions was pressed, not typed. */
  suggested: boolean;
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
  /**
   * It was started from Search, which looks across the chapter: the record
   * the page beside it has open is not what the question is about.
   */
  searched: boolean;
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
  searched: false,
  reading: "ready",
};

interface Thread {
  key: string;
  state: AskThreadState;
  draft: string;
  /** Waits for its screen to ask it. */
  question: AskFirstQuestion | null;
  /** What its field holds beside the words. */
  field: AskFieldStore;
  place: AskThreadPlace | null;
  askedAt: number;
  savedAt: number | null;
  /** The question being answered. */
  asking: AbortController | null;
  /** The read that fills it, or checks what it shows. */
  opening: AbortController | null;
  /** `askedAt` as that read began: a question asked since is not in it. */
  openedAfter: number;
}

// A key names one thread for as long as the app runs, in any store.
const run = Date.now().toString(36);
let nextKey = 0;
const newKey = () => `thread-${run}-${(nextKey += 1)}`;

const isLive = (exchange: AskExchange) => !exchange.kept;
const isWorking = (exchange: AskExchange) => exchange.phase === "working";

/**
 * How long after a question is sent a press on Stop is not one. Stop stands
 * where Send was, so a double press on Send lands on it.
 */
const STOP_AFTER_MS = 500;

/** Words typed, or things attached, that were never sent. */
const isUnsent = ({ draft, field }: Thread) =>
  draft.trim() !== "" ||
  field.get().picked.length > 0 ||
  field.get().photos.length > 0;

/**
 * A thread's turns after the server checked its kept ones as the member is
 * now (`ai.md` § Threads). An answer it took out goes here too, from the
 * thread and from the channel it was asked in. The rest stay as they are,
 * with their cards and thumbs. `added` is whether turns only the server has,
 * asked on another device, join the end.
 */
function checkedTurns(
  now: readonly AskExchange[],
  chat: AskThreadKept,
  added: boolean,
): AskExchange[] {
  // The server lists the turns it keeps in the order they were asked.
  let at = 0;
  const turns = now.map((turn) => {
    if (turn.savedIn !== chat.id) return turn;
    const kept = chat.exchanges[at];
    at += 1;
    return kept?.removed && !turn.removed ? { ...kept, id: turn.id } : turn;
  });
  return added ? [...turns, ...chat.exchanges.slice(at)] : turns;
}

export type AskThreadStore = ReturnType<typeof createAskThreadStore>;

export function createAskThreadStore() {
  const threads = new Map<string, Thread>();
  /** Each kept chat's key, so its row and its screen name one thread. */
  const keys = new Map<string, string>();
  /** Keys whose thread was dropped: a screen closing after can't revive one. */
  const dropped = new Set<string>();
  /** Threads nothing has been asked in yet, newest last: New thread's. */
  let blanks: readonly string[] = [];

  let held: readonly AskHeldThread[] = [];
  let channelTurns: readonly AskExchange[] = [];
  let busyChannels: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();

  const add = (key: string, state: Partial<AskThreadState> = {}): Thread => {
    const thread: Thread = {
      key,
      state: { ...BLANK, ...state },
      draft: "",
      question: null,
      field: createAskFieldStore(),
      place: null,
      askedAt: 0,
      savedAt: null,
      asking: null,
      opening: null,
      openedAfter: 0,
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
    blanks = blanks.filter((key) => key !== thread.key);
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

  const beginRead = (thread: Thread) => {
    thread.opening?.abort();
    thread.opening = new AbortController();
    thread.openedAfter = thread.askedAt;
  };

  /** Starts the read that fills a thread, over any turns it held. */
  const beginOpening = (thread: Thread) => {
    beginRead(thread);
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
     * nothing. With words it is another. No list shows a thread nothing was
     * asked in, so each one with something unsent in it waits its turn here:
     * New thread opens the newest, and the one before it once that is sent.
     */
    start: ({
      from = null,
      words = "",
      question,
    }: AskThreadStart = {}): string => {
      const waiting = blanks.flatMap((key) => threads.get(key) ?? []);
      if (waiting.length > 0 && !words.trim() && !question) {
        const thread = waiting.filter(isUnsent).at(-1) ?? waiting.at(-1)!;
        // Asked for by name again, a record comes back after its X.
        if (from) thread.field.set((now) => ({ ...now, dropped: null }));
        // Emptied since, it is no longer Search's.
        const searched = thread.state.searched && isUnsent(thread);
        if (
          !sameFrom(thread.state.from, from) ||
          searched !== thread.state.searched
        ) {
          set(thread, { from, searched });
          changed();
        }
        return thread.key;
      }
      const thread = add(newKey(), {
        from,
        searched: words.trim() !== "" || question !== undefined,
      });
      thread.draft = words;
      thread.question = question ?? null;
      waiting.filter((held) => !isUnsent(held)).forEach(drop);
      blanks = [...blanks, thread.key];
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
     * Opens a row's thread and answers its key at once. Opening reads it from
     * the server again, because that checks each answer against what the
     * member can still see: `opening` says which read that is. A thread asked
     * in since the app started is shown as it was left while that runs; any
     * other waits for it.
     */
    open: ({
      key: rowKey,
      conversationId,
      title,
    }: Pick<AskThreadRow, "key" | "conversationId" | "title">): string => {
      if (!conversationId) return rowKey;
      const key = keyFor(conversationId);
      const thread = threads.get(key) ?? add(key);
      if (thread.opening || thread.asking) return key;
      if (thread.state.exchanges.some(isLive)) {
        beginRead(thread);
        return key;
      }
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
      if (thread.state.reading === "ready") {
        // What it shows was being checked. A check that couldn't be read
        // changes nothing; the next open makes it again.
        const askedSince = thread.askedAt !== thread.openedAfter;
        if (result === "failed" || (result === "gone" && askedSince)) return;
        set(
          thread,
          result === "gone"
            ? { exchanges: [], reading: "gone" }
            : {
                exchanges: checkedTurns(
                  thread.state.exchanges,
                  result,
                  !askedSince,
                ),
                title: result.title,
              },
        );
      } else {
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
      }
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
          blanks = blanks.filter((held) => held !== thread.key);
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

    /**
     * Stops a thread's question where it is, as the member asked. The turn
     * stays with the words written so far, to be asked again
     * (`askTurnStopped`); the server stops its work when the request goes.
     */
    stop: (key: string) => {
      const thread = threads.get(key);
      if (!thread?.asking) return;
      if (Date.now() - thread.askedAt < STOP_AFTER_MS) return;
      set(thread, {
        exchanges: thread.state.exchanges.map((turn) =>
          isWorking(turn) ? askTurnStopped(turn) : turn,
        ),
      });
      thread.asking.abort();
      thread.asking = null;
      changed();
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

    /** Some thread holds words or photos nobody sent. */
    holdsUnsent: (): boolean => [...threads.values()].some(isUnsent),

    /** The question it was started with, handed over once. */
    takeQuestion: (key: string): AskFirstQuestion | null => {
      const thread = threads.get(key);
      const question = thread?.question ?? null;
      if (thread) thread.question = null;
      return question;
    },

    keepDraft: (key: string, words: string) => {
      const thread =
        threads.get(key) ?? (words && !dropped.has(key) ? add(key) : null);
      if (thread) thread.draft = words;
    },

    /**
     * What a thread's field holds beside its words, the same store for as
     * long as the thread is held. One dropped gets its own, kept nowhere.
     */
    field: (key: string): AskFieldStore =>
      threads.get(key)?.field ??
      (dropped.has(key) ? createAskFieldStore() : add(key).field),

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

    /**
     * Drops every thread Frapp answered in: the member turned it off, which
     * deletes them. A question still waiting for that Yes stays.
     */
    forgetAnswered: () => {
      const answered = [...threads.values()].filter(
        ({ state }) => state.conversationId || state.exchanges.some(isAnswered),
      );
      if (answered.length === 0) return;
      answered.forEach(drop);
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
