"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import {
  createAskThreadStore,
  type AskHeldThread,
  type AskThreadFrom,
  type AskThreadPlace,
  type AskThreadReading,
  type AskThreadRow,
  type AskFirstQuestion,
  type AskThreadStart,
  type AskThreadStore,
} from "./ask-thread-store";
import type { AskFieldStore } from "./ask-attach";
import { readsState, type ReadsState } from "./first-try";
import { AskThreadMemoryContext } from "./ask-threads-context";
import {
  askAgainInThread,
  askInThread,
  exchangesOfKept,
  type AskContext,
  type AskExchange,
  type AskOptions,
  type AskTurnActions,
} from "./use-ask";
import {
  ASK_CONVERSATION_GONE,
  askHistoryKeys,
  useAskConversations,
  type AskConversationRow,
} from "./use-ask-history";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * A member's threads with Frapp for the screens (#8548; `spec/behavior/ai.md`
 * § Threads), shared by web and the phone. `AskThreadsProvider` holds the
 * threads open since the app started, once, above every screen that shows
 * one: the chat list's rows, Ask's own screens, and each channel a member
 * asks `@Frapp` from. `useAsk` is one thread, `useAskThreadRows` the list,
 * `useAskThreads` the ways in.
 */

/** The threads and what asks in them, for the hooks here and the channels. */
export interface AskThreadsHeld {
  store: AskThreadStore;
  ask: (key: string, question: string, options?: AskOptions) => Promise<void>;
  /** Asks a turn's question again, in whichever thread it is in. */
  retry: (exchangeId: string, options?: AskOptions) => Promise<void>;
  actions: AskTurnActions;
}

const AskThreadsContext = createContext<AskThreadsHeld | null>(null);

/**
 * Holds the threads for everything under it. `scope` says whose they are (the
 * member and the chapter, as one string), so a thread never follows a member
 * into another chapter or account: when it changes, every question in flight
 * is stopped and there are no threads. Not a `key`, which would remount
 * everything under the provider too.
 */
export function AskThreadsProvider({
  scope,
  children,
}: {
  scope?: string | null;
  children: ReactNode;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const [held, setHeld] = useState(() => ({
    scope,
    store: createAskThreadStore(),
  }));
  // During render, so nothing under it ever draws the last member's threads.
  if (held.scope !== scope) {
    setHeld({ scope, store: createAskThreadStore() });
  }
  const { store } = held;
  useEffect(() => () => store.stopAll(), [store]);
  useEffect(() => countsAsUnsaved(store.holdsUnsent), [store]);

  const context = useMemo<AskContext>(
    () => ({ client, queryClient, chapterId }),
    [client, queryClient, chapterId],
  );
  const value = useMemo<AskThreadsHeld>(
    () => ({
      store,
      ask: (key, question, options) =>
        askInThread(context, store.turnsOf(key), question, options),
      retry: (exchangeId, options) => {
        const key = store.withTurn(exchangeId);
        return key
          ? askAgainInThread(context, store.turnsOf(key), exchangeId, options)
          : Promise.resolve();
      },
      actions: actionsOn(store),
    }),
    [store, context],
  );
  return createElement(
    AskThreadsContext.Provider,
    { value },
    createElement(AskThreadMemoryContext.Provider, { value: store }, children),
  );
}

function actionsOn(store: AskThreadStore): AskTurnActions {
  return {
    setProposal: (id, proposal) =>
      store.patchTurn(id, (turn) => ({ ...turn, proposal, resolution: null })),
    resolveProposal: (id, resolution) =>
      store.patchTurn(id, (turn) => ({ ...turn, resolution })),
    resolveCard: (id, suggestionId, end) =>
      store.patchTurn(id, (turn) => ({
        ...turn,
        cards: { ...turn.cards, [suggestionId]: end },
      })),
    dismissFromChannel: (id) =>
      store.patchTurn(id, (turn) =>
        turn.origin
          ? { ...turn, origin: { ...turn.origin, dismissed: true } }
          : turn,
      ),
  };
}

/** The threads held above this, for the hooks here and `ask-channel-turns`. */
export function useAskThreadsHeld(): AskThreadsHeld {
  const held = useContext(AskThreadsContext);
  if (!held) {
    throw new Error("Ask's threads must be used within an AskThreadsProvider");
  }
  return held;
}

/** The ways into a thread. Each answers the key its screen shows. */
export function useAskThreads(): {
  startThread: (start?: AskThreadStart) => string;
  openThread: (
    row: Pick<AskThreadRow, "key" | "conversationId" | "title">,
  ) => string;
  /** Drops a thread deleted on the server. */
  forgetThread: (conversationId: string) => void;
  /** Drops every thread a question was asked in. */
  forgetSavedThreads: () => void;
} {
  const { store } = useAskThreadsHeld();
  const read = useReadThread(store);
  return useMemo(
    () => ({
      startThread: store.start,
      openThread: (row) => {
        const key = store.open(row);
        read(key);
        return key;
      },
      forgetThread: store.forget,
      forgetSavedThreads: store.forgetSaved,
    }),
    [store, read],
  );
}

/** The reads on their way, so opening a row twice asks the server once. */
const reading = new WeakSet<AbortController>();

/**
 * Fills a thread that is waiting on the server, or checks one already shown
 * (`GET /v1/ai/ask/conversations/{id}`), never from a cache: a kept answer
 * is checked again on every open. One that is gone is dropped from the list.
 */
function useReadThread(store: AskThreadStore): (key: string) => void {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (key) => {
      const opening = store.opening(key);
      if (!opening || reading.has(opening.abort)) return;
      const { conversationId, abort } = opening;
      reading.add(abort);
      const read = async () => {
        try {
          const { data, error } = await client.GET(
            "/v1/ai/ask/conversations/{id}",
            {
              params: { path: { id: conversationId } },
              signal: abort.signal,
            },
          );
          if (error || !data) {
            const gone = codeOf(error) === ASK_CONVERSATION_GONE;
            store.opened(key, abort, gone ? "gone" : "failed");
            if (gone && chapterId && !abort.signal.aborted) {
              void queryClient.invalidateQueries({
                queryKey: askHistoryKeys.lists(chapterId),
              });
            }
            return;
          }
          store.opened(key, abort, {
            id: data.id,
            title: data.title,
            exchanges: exchangesOfKept(data),
          });
        } catch {
          store.opened(key, abort, "failed");
        }
      };
      void read();
    },
    [client, queryClient, chapterId, store],
  );
}

const NO_ROWS: readonly AskThreadRow[] = [];

/**
 * The member's threads, newest asked first: the kept ones, with those asked
 * in since the app started that the server hasn't kept, so a question left
 * mid-answer can be come back to. Opening or renaming a thread moves nothing.
 *
 * `rows` is the same array while an answer streams, so a list drawing it
 * redraws only when a row changes. `enabled` is whether this member has
 * Frapp Intelligence: without it there are none.
 */
export function useAskThreadRows({ enabled }: { enabled: boolean }): {
  rows: readonly AskThreadRow[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  refetch: () => void;
  /** Where the list's read stands, for the place the chat list holds. */
  reads: ReadsState;
} {
  const { store } = useAskThreadsHeld();
  const held = useSyncExternalStore(store.subscribe, store.held, store.held);
  const list = useAskConversations({ enabled });
  const { data, dataUpdatedAt, refetch } = list;
  const rows = useMemo(
    () =>
      enabled
        ? askThreadRows(data ?? [], dataUpdatedAt, held, store.keyFor)
        : NO_ROWS,
    [enabled, data, dataUpdatedAt, held, store],
  );
  return {
    rows,
    isPending: list.isPending,
    isError: list.isError,
    error: list.error,
    isFetching: list.isFetching,
    refetch: useCallback(() => void refetch(), [refetch]),
    reads: readsState([list]),
  };
}

/**
 * {@link useAskThreadRows}'s rows. A thread is drawn from the device while the
 * list can't have its last question yet: it is being answered, it failed, or
 * the server kept it since the list was read (`readAt`). One kept before that
 * and missing from the list was deleted elsewhere.
 *
 * A thread being answered leads whatever the device's clock says: its time is
 * the device's, and the others' are the server's.
 */
export function askThreadRows(
  kept: readonly AskConversationRow[],
  readAt: number,
  held: readonly AskHeldThread[],
  keyFor: (conversationId: string) => string,
): readonly AskThreadRow[] {
  const listed = new Set(kept.map(({ id }) => id));
  const since = (thread: AskHeldThread) =>
    thread.savedAt !== null && thread.savedAt >= readAt;
  const own = held.filter(
    (thread) =>
      thread.conversationId === null ||
      (!listed.has(thread.conversationId) && since(thread)),
  );
  // Asked in again since the list was read, by the chat each is kept in.
  const ahead = new Map(
    held
      .filter((thread) => {
        const unsaved =
          thread.savedAt === null ||
          thread.savedAt < Date.parse(thread.updatedAt);
        return thread.working || unsaved || since(thread);
      })
      .map((thread) => [thread.conversationId, thread]),
  );
  const rows: { row: AskThreadRow; working: boolean }[] = [
    ...own.map((thread) => ({
      row: {
        key: thread.key,
        conversationId: thread.conversationId,
        title: thread.title,
        updatedAt: thread.updatedAt,
        questions: thread.questions,
        made: thread.made,
      },
      working: thread.working,
    })),
    ...kept.map((chat) => {
      const thread = ahead.get(chat.id);
      return {
        row: {
          key: keyFor(chat.id),
          conversationId: chat.id,
          title: chat.title,
          updatedAt: thread?.updatedAt ?? chat.updated_at,
          questions: thread?.questions ?? chat.questions,
          made: chat.made,
        },
        working: thread?.working ?? false,
      };
    }),
  ];
  return rows
    .sort(
      (a, b) =>
        Number(b.working) - Number(a.working) ||
        Date.parse(b.row.updatedAt) - Date.parse(a.row.updatedAt),
    )
    .map(({ row }) => row);
}

/** One thread, and what can be done in it. */
export interface AskThreadView extends Omit<
  AskTurnActions,
  "dismissFromChannel"
> {
  exchanges: AskExchange[];
  /** A turn is waiting on the server. */
  working: boolean;
  /**
   * Adds a turn and resolves when it is over, however it ended; it never
   * rejects. Does nothing while this thread is answering, or is not `ready`.
   */
  ask: (question: string, options?: AskOptions) => Promise<void>;
  /** Asks a turn's question again in its place. */
  retry: (id: string, options?: AskOptions) => Promise<void>;
  /** Stops the question being answered. */
  stop: () => void;
  /** The chat it is kept in on the server, or null before the first one. */
  conversationId: string | null;
  /**
   * Its name for its own header, or null while it is blank. The member's own
   * words: never a press name, toast or property.
   */
  title: string | null;
  /** The record it was started from. */
  from: AskThreadFrom | null;
  /** Started from Search: no record of the page's goes with its questions. */
  searched: boolean;
  reading: AskThreadReading;
  /** Reads it again after `failed`. */
  readAgain: () => void;
  /** Its unsent words. Read as its field opens; keeping them redraws nothing. */
  draft: () => string;
  keepDraft: (words: string) => void;
  /** The question it was started with, once: its screen asks it. */
  takeQuestion: () => AskFirstQuestion | null;
  /** What its field holds beside the words, for `useAskAttachments`. */
  field: AskFieldStore;
  /** Where it was scrolled to, or null the first time it is shown. */
  place: () => AskThreadPlace | null;
  keepPlace: (place: AskThreadPlace) => void;
}

/**
 * One thread, by the key `useAskThreads` answered. A key nothing was asked
 * under reads as a blank thread, and asking there starts it.
 */
export function useAsk(key: string): AskThreadView {
  const { store, ask, retry, actions } = useAskThreadsHeld();
  const read = useReadThread(store);
  const get = useCallback(() => store.get(key), [store, key]);
  const state = useSyncExternalStore(store.subscribe, get, get);
  const does = useMemo(
    () => ({
      ask: (question: string, options?: AskOptions) =>
        ask(key, question, options),
      retry,
      stop: () => store.stop(key),
      setProposal: actions.setProposal,
      resolveProposal: actions.resolveProposal,
      resolveCard: actions.resolveCard,
      readAgain: () => {
        store.openAgain(key);
        read(key);
      },
      draft: () => store.draft(key),
      keepDraft: (words: string) => store.keepDraft(key, words),
      takeQuestion: () => store.takeQuestion(key),
      field: store.field(key),
      place: () => store.place(key),
      keepPlace: (place: AskThreadPlace) => store.keepPlace(key, place),
    }),
    [store, key, ask, retry, actions, read],
  );
  return useMemo(
    () => ({
      ...does,
      ...state,
      working: state.exchanges.some(({ phase }) => phase === "working"),
    }),
    [does, state],
  );
}
