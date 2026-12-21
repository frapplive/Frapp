"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf, throwUnlessOk, type components } from "@repo/api-sdk";
import type { AskConversationRead } from "./use-ask-history";
import { askHistoryKeys } from "./use-ask-history";
import {
  ASK_COPY,
  ASK_STREAM_VERSION,
  askHistory,
  createAskStreamReader,
  type AskAnswer,
  type AskAttachedShown,
  type AskEffort,
  askStepsOn,
  askStepsStopped,
  type AskStreamEvent,
  type AskSuggestion,
  type AskWorkStep,
} from "@repo/validation";
import type { AskPhotoAttached } from "./ask-attach";
import { errorCopy } from "./error-copy";
import type { ActResponse } from "./use-act";
import type { AiSuggestion } from "./use-ai-suggestions";
import type { AskCardEnding } from "./use-ask-cards";
import { aiConsentKey, isAiNotAvailable } from "./use-ai";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * Frapp Intelligence on the client (#450, #451, `spec/behavior/ai.md`), shared by web
 * and, when its slice comes, mobile.
 *
 * The answer arrives as a stream of events whose format lives in
 * `@repo/validation` (`ask.ts`). What this module adds is the reading: the
 * step the server is on, the text as it is written, and then the checked
 * answer, which replaces what streamed, or the proposal card the member's
 * words asked for.
 *
 * It also holds the open thread (`ai.md`): every turn of this sitting, in
 * order. The server reads nothing back between questions, so the turns before
 * a question are sent with it (`askHistory`). A screen that asks to save
 * (`AskOptions.save`, Ask's own page) keeps the thread in All threads
 * (#7369): the first question starts a thread there and the rest go into it,
 * and `open` puts a kept thread back on screen to carry on. Questions asked
 * with `@Frapp` in a channel are held apart in `channelExchanges` inside the
 * same `AskConversationProvider`: each is its own saved thread, and starting
 * or opening another thread leaves them drawn in their channel.
 */

/** `GET /v1/ai/ask`: whether exchanges are being kept, and who may change that. */
export type AskStatus = components["schemas"]["AskStatusDto"];

const askStatusKey = (chapterId: string | null | undefined) =>
  ["ai", "ask", "status", chapterId] as const;

/**
 * What Ask needs before the first question, or `null` when the server has no
 * AI. Read again each time the panel opens (`staleTime` is short): the
 * "answers are being saved" line has to be true at the moment of asking.
 */
export function useAskStatus(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: askStatusKey(chapterId),
    queryFn: async ({ signal }): Promise<AskStatus | null> => {
      const result = await client.GET("/v1/ai/ask", { signal });
      if (isAiNotAvailable(result.error)) return null;
      throwUnlessOk(result);
      if (result.data === undefined) {
        throw new Error("The Ask route returned no body.");
      }
      return result.data;
    },
    staleTime: 30_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

const askSuggestionsKey = (chapterId: string | null | undefined) =>
  ["ai", "ask", "suggestions", chapterId] as const;

/**
 * What Ask opens with for this member (#4700): questions and one request
 * built on the server from their own records, with no model call. Empty
 * until it arrives and whenever it cannot be read, so a screen shows its
 * plain opening and nothing waits on this.
 *
 * Read when Ask opens, and never again while it is open: a list on screen
 * does not change under a thumb. Reopened within a minute it is the same
 * list. Reopened later it is read again, and it is empty until the new one
 * arrives, so a row for a task finished since is never shown and then
 * swapped for another.
 */
export function useAskSuggestions(options?: { enabled?: boolean }): {
  suggestions: AskSuggestion[];
} {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const query = useQuery({
    queryKey: askSuggestionsKey(chapterId),
    queryFn: async ({ signal }): Promise<AskSuggestion[]> => {
      const result = await client.GET("/v1/ai/ask/suggestions", { signal });
      if (isAiNotAvailable(result.error)) return [];
      throwUnlessOk(result);
      return result.data?.suggestions ?? [];
    },
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
  return { suggestions: query.isFetching ? [] : (query.data ?? []) };
}

/**
 * The president turning the beta diagnostics window on (`on: true`) or off.
 * The server's answer is written into the cached status, so the settings row
 * and Ask's "being saved" line change together.
 */
export function useSetAskDiagnostics() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["ai-ask", "diagnostics"],
    retry: false,
    mutationFn: async (on: boolean) => {
      const result = on
        ? await client.POST("/v1/ai/ask/diagnostics")
        : await client.DELETE("/v1/ai/ask/diagnostics");
      throwUnlessOk(result);
      if (result.data === undefined) {
        throw new Error("The Ask route returned no body.");
      }
      return result.data;
    },
    onSuccess: (diagnostics) => {
      queryClient.setQueryData(askStatusKey(chapterId), (): AskStatus => ({
        saved_until: diagnostics.ends_at,
        diagnostics,
      }));
    },
    onError: () => {
      // Already on in another tab, or the presidency moved: read it again.
      void queryClient.invalidateQueries({ queryKey: askStatusKey(chapterId) });
    },
  });
}

/** How a proposal card ended, so its turn can say so in the card's place. */
export type AskProposalResolution = (
  | {
      kind: "done";
      /** "Task created", "Gave 5 points to 12 members". */
      line: string;
      /** The page the change can be seen on, or null for none. Open. */
      page: string | null;
      /** What was made, when the card can link to it (an event). */
      id?: string | null;
    }
  | { kind: "cancelled" }
  /**
   * It stopped waiting before the member decided here. `why` is what the
   * server says became of it (#7740); absent, it is only known to be gone.
   */
  | { kind: "gone"; why?: AskCardEnding }
) & {
  /**
   * The card as it stood when it ended, with the member's changes on it, so
   * it stays in the conversation greyed out rather than shrinking to a line
   * (Paul, 2026-11-16, #5148). Absent when it is not known, such as an event
   * made in the full form, whose details are the form's.
   */
  shown?: AiSuggestion | null;
};

/**
 * Where a turn was asked, when that was a chat composer (`@Frapp`, #4713).
 * The turn is drawn in that channel for the asker alone, at the moment it
 * was asked, as well as in Ask's thread. It is never a message: nothing
 * about it is sent to the channel.
 */
interface AskOrigin {
  channelId: string;
  /** When it was asked (ISO), which is where it sits among the messages. */
  at: string;
  /**
   * The newest message in the channel when it was asked, by the key the
   * list draws it under (`client_message_id ?? id`), or null for none. The
   * turn sits under that message; `at` places it when the message is gone.
   * A key, because two clocks need not agree on which message came first.
   */
  after?: string | null;
  /** The member dismissed it from the channel. Its saved thread stays in All threads. */
  dismissed?: boolean;
}

/** One turn: what the member typed and what has come back for it so far. */
export interface AskExchange {
  /** This turn's place in the conversation: a list key, and what the turn's changes name. */
  id: string;
  question: string;
  /**
   * The member tapped this from the opening suggestions and did not type it.
   * It can name a record another member wrote, so it is sent without
   * `actions` and marked in later history (`ask.ts`).
   */
  suggested?: boolean;
  /**
   * Earlier turns were sent with this question. Its answer leaned on them,
   * so it is not offered to the channel (`ai.ask.post.follow_up`, #4713).
   */
  followedUp?: boolean;
  /**
   * The server's id for this ask, from the stream's `start` event: what
   * "Report this" names (#4315). Null until the stream begins.
   */
  askId?: string | null;
  /** `working` until the server's `done`; `failed` when no answer arrived. */
  phase: "working" | "done" | "failed";
  /**
   * The step the server last named, while working. Open on the wire. Null
   * while a working turn has not been sent yet (the AI question is open).
   */
  step: string | null;
  /**
   * The turn's steps (#5427, `askStepsOn`): each read with its kind, its
   * state and what it found. Kept once the answer lands, for the rows under
   * the thinking line's caret (`askReadRows`). Absent before the stream begins.
   */
  steps?: readonly AskWorkStep[];
  /** When the question was sent to the server (ms since the epoch). */
  startedAt?: number;
  /**
   * How long Frapp thought before its answer or card began, for "Thought for
   * 12 seconds" (#6287). Unset while it thinks; a read after words were
   * written unsets it again, since those words were not the answer.
   */
  thoughtMs?: number;
  /** The text as it streams. A preview: `answer` replaces it. */
  preview: string;
  answer: AskAnswer | null;
  /**
   * The member asked for something to be done: the card, the choice of
   * event, or what was left unsaid, in place of an answer. Nothing has
   * changed until the card is confirmed.
   */
  proposal: ActResponse | null;
  /** Set once the proposal was confirmed or dismissed. */
  resolution: AskProposalResolution | null;
  /**
   * How each card under the answer ended (`answer.proposals`, #4904), by the
   * suggestion's id. A card not named here is still waiting.
   */
  cards?: Record<string, AskCardEnd>;
  /** Why it failed, in words to show, and whether asking again may work. */
  failure: { message: string; retryable: boolean } | null;
  /** Set when the turn was asked from a chat composer. */
  origin?: AskOrigin;
  /**
   * The saved thread id for a channel turn (`origin`), from the stream's
   * `conversation` event (#8548): deleting that thread removes the drawn
   * answer from the channel too.
   */
  conversationId?: string | null;
  /**
   * The records attached to the question: the field's chips, the page the
   * web panel sits beside or the screen the phone opened Ask over first
   * (#7997; Paul, 2026-12-19: the + attaches chats, events and tasks).
   */
  attached?: readonly AskAttachedShown[];
  /**
   * Photos attached to the question (#8327), drawn over it: from the device
   * in this sitting, or by a link that works for an hour once read back
   * from History.
   */
  photos?: readonly AskPhotoAttached[];
  /** `more` when this is the answer to Think harder (#4904). */
  effort?: AskEffort;
  /**
   * The turn was read back from History (#7369), not asked in this sitting.
   * Its answer is the one that was shown, with no thumbs, report or Think
   * harder: those belong to the live turn.
   */
  kept?: true;
  /**
   * A kept answer that was taken out (`AskConversationTurn.removed`): the
   * screen shows `ASK_HISTORY_COPY.removedAnswer` in its place.
   */
  removed?: true;
  /**
   * A kept turn that ended in a card: the card's suggestion id, read back
   * live and shown as it stands now, or null when no card was made (a
   * choice of event, or something left unsaid), which reads as no longer
   * waiting.
   */
  keptCard?: { suggestionId: string | null };
}

/** A turn's steps from the moment its question is sent: the search, working. */
const SEARCHING_STEPS: readonly AskWorkStep[] = askStepsOn([], {
  v: ASK_STREAM_VERSION,
  type: "status",
  step: "searching",
});

/** An answer no stream was opened for: the server refused before it began. */
function unavailable(reason: string): AskAnswer {
  return {
    status: "unavailable",
    reason,
    text: "",
    citations: [],
    sources: [],
    left_out_messages: 0,
    unverified_citations: 0,
    truncated: false,
    saved: false,
  };
}

/** The pre-stream refusals a client acts on, as the answer they amount to. */
const REFUSAL_REASONS: Record<string, string> = {
  "ai.consent.required": "consent_required",
  "ai.chapter_off": "chapter_off",
  "ai.not_available": "not_available",
};

/** The exchange after one stream event. Pure, so it is tested without a stream. */
export function applyAskEvent(
  exchange: AskExchange,
  event: AskStreamEvent,
  now: number = Date.now(),
): AskExchange {
  // `done`, `proposal` and `error` are final: a late delta never reopens a turn.
  if (exchange.phase !== "working") return exchange;
  const next = timed(applyToTurn(exchange, event), event, now);
  // Text is most of a stream and moves no step.
  return event.type === "text"
    ? next
    : { ...next, steps: askStepsOn(exchange.steps ?? [], event) };
}

/**
 * The thinking ends when the answer's words, or its card, begin; a read
 * after that means those words were thinking too (#6287).
 */
function timed(
  exchange: AskExchange,
  event: AskStreamEvent,
  now: number,
): AskExchange {
  const begins =
    (event.type === "text" && event.delta !== "") ||
    (event.type === "status" && event.step === "writing") ||
    event.type === "done" ||
    event.type === "proposal";
  if (begins) {
    if (exchange.thoughtMs !== undefined || exchange.startedAt === undefined) {
      return exchange;
    }
    return { ...exchange, thoughtMs: Math.max(0, now - exchange.startedAt) };
  }
  if (event.type === "status" && exchange.thoughtMs !== undefined) {
    return { ...exchange, thoughtMs: undefined };
  }
  return exchange;
}

function applyToTurn(
  exchange: AskExchange,
  event: AskStreamEvent,
): AskExchange {
  switch (event.type) {
    case "step":
      return exchange;
    // The chat the turn was saved in (#7363): the conversation, not the
    // turn, holds it (`useAskConversation`).
    case "conversation":
      return exchange;
    case "start":
      return { ...exchange, askId: event.ask_id };
    case "status":
      // What each step read is kept in `steps` (`askStepsOn`).
      return { ...exchange, step: event.step };
    case "text":
      return { ...exchange, preview: exchange.preview + event.delta };
    case "done":
      return {
        ...exchange,
        phase: "done",
        step: null,
        preview: "",
        answer: event.answer,
      };
    case "proposal":
      return {
        ...exchange,
        phase: "done",
        step: null,
        preview: "",
        // The shape `POST /v1/ai/act` answers with; open on the wire, and
        // the card shows a status it does not know as the generic line.
        proposal: event.act as unknown as ActResponse,
      };
    case "error":
      // Nothing shown so far stands (`ask.ts`), so the preview goes too.
      return {
        ...exchange,
        phase: "failed",
        step: null,
        preview: "",
        failure: { message: ASK_COPY.failed, retryable: event.retryable },
      };
  }
}

function failed(exchange: AskExchange, message: string): AskExchange {
  return {
    ...exchange,
    phase: "failed",
    step: null,
    // What it was doing never ended: no list over the failure (#5427).
    steps: askStepsStopped(),
    preview: "",
    failure: { message, retryable: true },
  };
}

/**
 * What is sent as the conversation before a new question: the turns that
 * finished, oldest first. A turn that failed or never reached the server
 * said nothing worth carrying.
 */
function askHistoryOf(exchanges: readonly AskExchange[]) {
  return askHistory(
    exchanges
      .filter(
        (exchange) =>
          exchange.phase === "done" &&
          exchange.answer?.status !== "unavailable",
      )
      .map(({ question, answer, suggested }) => ({
        question,
        answer,
        suggested,
      })),
  );
}

export interface AskOptions {
  /** The "answers are being saved" line was on screen (`ask.ts`). */
  savedNoticeShown?: boolean;
  /** This screen shows proposal cards, and the member may have Frapp act. */
  actions?: boolean;
  /**
   * The words are an opening suggestion the member tapped, not ones they
   * typed. A suggested turn never asks for a card, whatever `actions` says.
   */
  suggested?: boolean;
  /**
   * This screen draws Ask's edits to an existing event (#7997): the new
   * app's Ask. The old app's cards can't, so it never asks for them.
   */
  cardEdits?: boolean;
  /**
   * Runs after the question is on screen and before it is sent: the AI
   * sheet's gate. False ends the turn as "answer the AI question first"; a
   * throw ends it as a failure to try again.
   */
  gate?: () => Promise<boolean>;
  /**
   * The channel whose composer this was typed in, with `@Frapp` (#4713).
   * The turn is then also drawn there, for the asker alone, and the request
   * says which door it came through. A turn asked again keeps where it was
   * first asked.
   */
  channelId?: string;
  /** With `channelId`: the newest message there now (`AskOrigin.after`). */
  afterMessage?: string | null;
  /**
   * The records attached to the question: the field's chips (the page or
   * screen Ask opened beside first, #7997). The server looks each id up as
   * the member (`AskFromService`), so "this event" means it. Not with
   * `channelId`, which says it itself. A turn asked again keeps what it was
   * first asked with.
   */
  attached?: readonly AskAttachedShown[];
  /**
   * Photos attached to the question (#8327), each sent by the path its
   * upload resolved. Not with `channelId`: a question from a channel carries
   * none. A turn asked again keeps what it was first asked with.
   */
  photos?: readonly AskPhotoAttached[];
  /**
   * `more` for Think harder (#4904): passed to `retry`, it asks the turn's
   * question again in its place with more effort, and counts the tap against
   * the answer it replaces. A turn asked again later keeps it.
   */
  effort?: AskEffort;
  /**
   * Keep the turn in the member's threads (#7369): Ask's own page sends it.
   * The first kept question starts a thread and the rest go into it. A turn
   * asked from a channel (`channelId`) is always saved as its own thread.
   */
  save?: boolean;
}

let nextExchange = 0;

/** A kept chat's turns as the conversation holds them (#7369). */
export function exchangesOfKept(chat: AskConversationRead): AskExchange[] {
  return chat.turns.map((turn) => ({
    id: `turn-${(nextExchange += 1)}`,
    question: turn.question,
    phase: "done",
    step: null,
    preview: "",
    answer: turn.answer as AskAnswer | null,
    proposal: null,
    resolution: null,
    failure: null,
    kept: true,
    ...(turn.removed ? { removed: true } : {}),
    ...(turn.attached?.length ? { attached: turn.attached } : {}),
    ...(turn.photos?.length ? { photos: turn.photos } : {}),
    ...(turn.card
      ? { keptCard: { suggestionId: turn.card.suggestion_id } }
      : {}),
  }));
}

/**
 * How one of an answer's cards ended. The headline is kept with it because a
 * decided suggestion is no longer served, and the line that takes the card's
 * place still says what it was about.
 */
export interface AskCardEnd {
  resolution: AskProposalResolution;
  headline: string | null;
}

/** The open thread and channel turns, and what can be done to them. */
export interface AskConversation {
  exchanges: AskExchange[];
  /** Turns asked with `@Frapp` in channels, held apart from the open thread. */
  channelExchanges: AskExchange[];
  /** A turn is waiting on the server (in the open thread or in a channel). */
  working: boolean;
  /** A turn in the open thread is waiting on the server (ignoring channel turns). */
  threadWorking: boolean;
  ask: (question: string, options?: AskOptions) => Promise<void>;
  retry: (id: string, options?: AskOptions) => Promise<void>;
  /** Replaces a turn's proposal: the event picked for "everyone who came". */
  setProposal: (id: string, proposal: ActResponse) => void;
  /** Records that a turn's card was confirmed or dismissed. */
  resolveProposal: (id: string, resolution: AskProposalResolution) => void;
  /** Records how one of the cards under a turn's answer ended. */
  resolveCard: (id: string, suggestionId: string, end: AskCardEnd) => void;
  /**
   * The saved thread open on screen (#7369), or null before its first kept
   * question and after `reset`.
   */
  conversationId: string | null;
  /**
   * Puts a kept thread on screen in place of the open thread (#7369), so
   * the member carries on in it. Leaves channel turns intact.
   */
  open: (chat: AskConversationRead) => void;
  /**
   * Takes a turn asked from a channel out of that channel's view. Its saved
   * thread stays in All threads.
   */
  dismissFromChannel: (id: string) => void;
  /**
   * Called when a saved thread is deleted: resets the open thread if it is
   * that thread, and removes any drawn channel answer saved in it (#8548).
   */
  removeConversation: (conversationId: string) => void;
  stop: () => void;
  reset: () => void;
}

const AskConversationContext = createContext<AskConversation | null>(null);

/**
 * Holds the open thread and channel turns for everything under it (#4713,
 * #8548): Ask's own screen and each channel a member asks `@Frapp` from share
 * one busy gate and thread deletion sync while keeping channel turns apart
 * from the open thread. `scope` says whose it is, so neither follows a member
 * into another chapter or account.
 */
export function AskConversationProvider({
  scope,
  children,
}: {
  /**
   * Whose state this is, as one string (the member and the chapter).
   * When it changes both the open thread and channel turns clear. Not a
   * `key`, which would remount everything under the provider too.
   */
  scope?: string | null;
  children: ReactNode;
}) {
  const { conversation, clearAll } = useAskConversationState();
  const held = useRef(scope);
  useEffect(() => {
    if (held.current === scope) return;
    held.current = scope;
    clearAll();
  }, [scope, clearAll]);
  return createElement(
    AskConversationContext.Provider,
    { value: conversation },
    children,
  );
}

/**
 * Asks, and holds the conversation on screen.
 *
 * `ask` adds a turn and resolves when it is over, however it ended; it never
 * rejects. `retry` asks a failed turn's question again in its place at the
 * end. `stop` abandons the question in flight and takes its turn away
 * (closing the panel), and `reset` starts a new conversation.
 *
 * Under an `AskConversationProvider` this is the shared conversation. With
 * none above it, the caller holds a conversation of its own, as every caller
 * did before #4713.
 */
export function useAsk(): AskConversation {
  const shared = useContext(AskConversationContext);
  // Always called, so the hook order is the same either way; with a shared
  // conversation this one is never asked anything and stays empty.
  const own = useAskConversation();
  return shared ?? own;
}

/**
 * The turns of the conversation that were asked from this channel and not
 * dismissed there, oldest first. Empty with no channel.
 */
export function askTurnsInChannel(
  exchanges: readonly AskExchange[],
  channelId: string | null | undefined,
): AskExchange[] {
  if (!channelId) return [];
  return exchanges.filter(
    (exchange) =>
      exchange.origin?.channelId === channelId && !exchange.origin.dismissed,
  );
}

/** The key turns are listed under when they sit above every row. */
export const ASK_TURNS_ABOVE_ALL = "";

/**
 * Where each turn asked in a channel sits among that channel's rows: under
 * the row it names (`AskOrigin.after`), or, when that row is not in the list,
 * under the last row sent at or before the turn was asked. A turn older than
 * every row sits above them all ({@link ASK_TURNS_ABOVE_ALL}).
 *
 * `rows` are the list's rows, oldest first. Both clients draw from this, so
 * a turn is in the same place on each.
 */
export function placeAskTurns<T extends Pick<AskExchange, "origin">>(
  rows: readonly { key: string; at: string }[],
  turns: readonly T[],
): Map<string, T[]> {
  const placed = new Map<string, T[]>();
  if (turns.length === 0) return placed;
  const keys = new Set(rows.map((row) => row.key));
  for (const turn of turns) {
    if (!turn.origin) continue;
    let under = ASK_TURNS_ABOVE_ALL;
    if (turn.origin.after && keys.has(turn.origin.after)) {
      under = turn.origin.after;
    } else {
      const asked = Date.parse(turn.origin.at);
      for (const row of rows) {
        // An unreadable time sorts the row before the turn: a turn is never
        // lifted above a message because of a bad date on it.
        const sent = Date.parse(row.at);
        if (!Number.isNaN(sent) && sent > asked) break;
        under = row.key;
      }
    }
    const list = placed.get(under);
    if (list) list.push(turn);
    else placed.set(under, [turn]);
  }
  return placed;
}

function useAskConversation(): AskConversation {
  return useAskConversationState().conversation;
}

function useAskConversationState(): {
  conversation: AskConversation;
  clearAll: () => void;
} {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const [exchanges, setExchanges] = useState<AskExchange[]>([]);
  const [channelExchanges, setChannelExchanges] = useState<AskExchange[]>([]);
  // The saved thread open on screen: a ref for `run`, state for the screen.
  const kept = useRef<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const keepIn = useCallback((id: string | null) => {
    kept.current = id;
    setConversationId(id);
  }, []);
  // What `ask` reads from: state as of the last render is a turn behind when
  // two calls land in one tick.
  const latest = useRef<AskExchange[]>([]);
  const latestChannel = useRef<AskExchange[]>([]);
  const inFlight = useRef<{ abort: AbortController; channel: boolean } | null>(
    null,
  );

  const write = useCallback(
    (change: (current: AskExchange[]) => AskExchange[]) => {
      latest.current = change(latest.current);
      setExchanges(latest.current);
    },
    [],
  );

  const writeChannel = useCallback(
    (change: (current: AskExchange[]) => AskExchange[]) => {
      latestChannel.current = change(latestChannel.current);
      setChannelExchanges(latestChannel.current);
    },
    [],
  );

  const stop = useCallback(() => {
    inFlight.current?.abort.abort();
    inFlight.current = null;
    if (latest.current.some((exchange) => exchange.phase === "working")) {
      write((current) =>
        current.filter((exchange) => exchange.phase !== "working"),
      );
    }
    if (latestChannel.current.some((exchange) => exchange.phase === "working")) {
      writeChannel((current) =>
        current.filter((exchange) => exchange.phase !== "working"),
      );
    }
  }, [write, writeChannel]);

  const stopThread = useCallback(() => {
    if (inFlight.current && !inFlight.current.channel) {
      inFlight.current.abort.abort();
      inFlight.current = null;
    }
    if (latest.current.some((exchange) => exchange.phase === "working")) {
      write((current) =>
        current.filter((exchange) => exchange.phase !== "working"),
      );
    }
  }, [write]);

  const reset = useCallback(() => {
    stopThread();
    write(() => []);
    keepIn(null);
  }, [stopThread, write, keepIn]);

  const clearAll = useCallback(() => {
    stop();
    write(() => []);
    writeChannel(() => []);
    keepIn(null);
  }, [stop, write, writeChannel, keepIn]);

  const open = useCallback(
    (chat: AskConversationRead) => {
      stopThread();
      write(() => exchangesOfKept(chat));
      keepIn(chat.id);
    },
    [stopThread, write, keepIn],
  );

  // A screen that unmounts mid-answer stops paying for the rest of it.
  useEffect(
    () => () => {
      inFlight.current?.abort.abort();
      inFlight.current = null;
    },
    [],
  );

  const patch = useCallback(
    (id: string, change: (current: AskExchange) => AskExchange) => {
      if (latest.current.some((exchange) => exchange.id === id)) {
        write((current) =>
          current.map((exchange) =>
            exchange.id === id ? change(exchange) : exchange,
          ),
        );
      }
      if (latestChannel.current.some((exchange) => exchange.id === id)) {
        writeChannel((current) =>
          current.map((exchange) =>
            exchange.id === id ? change(exchange) : exchange,
          ),
        );
      }
    },
    [write, writeChannel],
  );

  const run = useCallback(
    async (
      question: string,
      options: AskOptions | undefined,
      drop?: string,
    ) => {
      const trimmed = question.trim();
      if (!trimmed) return;
      // One question at a time: a turn still waiting is abandoned.
      stop();
      const abort = new AbortController();
      const id = `turn-${(nextExchange += 1)}`;
      // Find a turn being asked again (Try again, Think harder) in whichever
      // list holds it: the open thread or the channel turns.
      const threadAt = drop
        ? latest.current.findIndex((exchange) => exchange.id === drop)
        : -1;
      const channelAt =
        drop && threadAt < 0
          ? latestChannel.current.findIndex((exchange) => exchange.id === drop)
          : -1;
      const again =
        threadAt >= 0
          ? latest.current[threadAt]
          : channelAt >= 0
            ? latestChannel.current[channelAt]
            : undefined;
      const origin: AskOrigin | undefined = again
        ? again.origin
        : options?.channelId
          ? {
              channelId: options.channelId,
              at: new Date().toISOString(),
              after: options.afterMessage ?? null,
            }
          : undefined;
      const isChannel = Boolean(origin);
      inFlight.current = { abort, channel: isChannel };

      const list = isChannel ? latestChannel.current : latest.current;
      const at = isChannel ? channelAt : threadAt;
      const earlier = at >= 0 ? list.slice(0, at) : list.slice();
      const later = at >= 0 ? list.slice(at + 1) : [];
      // Each `@Frapp` question in a channel is its own thread: it leans on no
      // earlier turns and is never `followedUp`.
      const history = isChannel ? [] : askHistoryOf(earlier);
      const effort = options?.effort ?? again?.effort;
      const attached = origin
        ? undefined
        : again
          ? again.attached
          : options?.attached?.length
            ? options.attached
            : undefined;
      // A turn asked again keeps its photos; one read back from All threads has
      // no path to send them by, and is never asked again.
      const photos = origin
        ? undefined
        : again
          ? again.photos
          : options?.photos?.length
            ? options.photos
            : undefined;
      const photoPaths = photos?.flatMap((photo) =>
        photo.storagePath ? [photo.storagePath] : [],
      );
      // Kept on Ask's own page (`options.save`) and for every `@Frapp`
      // question in a channel (`origin`). Try again / Think harder is kept
      // only if the turn failed or was never kept itself (and, in a multi-turn
      // thread, is the last turn).
      const save = isChannel
        ? !again ||
          again.phase === "failed" ||
          again.answer?.status === "unavailable" ||
          !again.conversationId
        : options?.save === true &&
          (!again ||
            (at === latest.current.length - 1 &&
              (again.phase === "failed" ||
                again.answer?.status === "unavailable")));
      const keptIn = save && !isChannel ? kept.current : null;
      // Think harder on an answer is counted against that answer's kept
      // trace (`think_harder`), once the harder question is really sent.
      const replaced =
        options?.effort === "more" ? again?.answer?.ask_id : undefined;
      /** Applies a change unless this turn was abandoned. */
      const update = (change: (current: AskExchange) => AskExchange) => {
        if (inFlight.current?.abort === abort) patch(id, change);
      };

      const targetWrite = isChannel ? writeChannel : write;
      targetWrite(() => [
        ...earlier,
        {
          id,
          question: trimmed,
          ...(options?.suggested ? { suggested: true } : {}),
          ...(history.length > 0 ? { followedUp: true } : {}),
          phase: "working",
          // Nothing is being searched while the AI question is still on
          // screen, so the turn says nothing until the request is sent.
          step: options?.gate ? null : "searching",
          // The search is the first step, drawn from the moment it is sent.
          steps: options?.gate ? [] : SEARCHING_STEPS,
          ...(options?.gate ? {} : { startedAt: Date.now() }),
          preview: "",
          answer: null,
          proposal: null,
          resolution: null,
          failure: null,
          ...(origin ? { origin } : {}),
          ...(isChannel && again?.conversationId
            ? { conversationId: again.conversationId }
            : {}),
          ...(attached ? { attached } : {}),
          ...(photos ? { photos } : {}),
          ...(effort === "more" ? { effort } : {}),
        },
        ...later,
      ]);

      try {
        if (options?.gate) {
          let agreed: boolean;
          try {
            agreed = await options.gate();
          } catch (error) {
            update((current) =>
              failed(current, errorCopy(error, ASK_COPY.failed)),
            );
            return;
          }
          if (!agreed) {
            update((current) => ({
              ...current,
              phase: "done",
              step: null,
              answer: unavailable("consent_required"),
            }));
            return;
          }
          if (abort.signal.aborted) return;
          update((current) => ({
            ...current,
            step: "searching",
            steps: SEARCHING_STEPS,
            startedAt: Date.now(),
          }));
        }
        if (replaced) {
          // One word, and a count that fails is dropped.
          void Promise.resolve()
            .then(() =>
              client.POST("/v1/ai/ask/{ask_id}/signals", {
                params: { path: { ask_id: replaced } },
                body: { signal: "think_harder" },
              }),
            )
            .catch(() => undefined);
        }
        const result = await client.POST("/v1/ai/ask", {
          body: {
            question: trimmed,
            ...(history.length > 0 ? { history } : {}),
            // With the card, the cards an answer can come with (#4904): both
            // clients draw `answer.proposals`. A server from before #4980
            // refuses the field; web deploys with the API and a phone build
            // or update ships only after its API has.
            ...(options?.actions && !options.suggested
              ? // Ten cards and the event shapes of #6099 too.
                {
                  actions: true,
                  answer_cards: true,
                  card_shapes: true,
                  // Only a screen that draws an event edit's card (#7997).
                  ...(options.cardEdits ? { card_edits: true } : {}),
                }
              : {}),
            ...(options?.savedNoticeShown ? { saved_notice_shown: true } : {}),
            // Only the new door is named: a server from before #4713
            // refuses a field it does not know, and "ask" is its default.
            ...(origin ? { door: "chat_private" as const } : {}),
            // What the member had open, so "this channel" means something
            // to the tool loop (#4904); on Ask's own field, the records its
            // chips attach (#7997). A server from before `attached` refuses
            // the field; web deploys with the API and a phone build or
            // update ships only after its API has.
            ...(origin
              ? { from: { channel_id: origin.channelId } }
              : attached
                ? { attached: attached.map(({ kind, id }) => ({ kind, id })) }
                : {}),
            // Photos (#8327): only ever sent by a build whose API takes them.
            ...(photoPaths?.length ? { photos: photoPaths } : {}),
            // Only ever sent from an answer the tool loop wrote, so the
            // server that gets it knows the field.
            ...(effort === "more" ? { effort } : {}),
            // Threads (#7369, #8548): the thread to add the turn to, or a new one.
            ...(save
              ? keptIn
                ? { conversation_id: keptIn }
                : { save_history: true }
              : {}),
          },
          parseAs: "stream",
          signal: abort.signal,
        });
        if (result.error !== undefined || !result.response.ok) {
          const reason = REFUSAL_REASONS[codeOf(result.error) ?? ""];
          if (reason === "consent_required") {
            // The server says the member has not said yes, so what this
            // client holds is out of date (a No on another device, or a new
            // sheet). Read it again, so the way back opens the sheet.
            await queryClient.invalidateQueries({ queryKey: aiConsentKey });
          }
          update((current) =>
            reason
              ? {
                  ...current,
                  phase: "done",
                  step: null,
                  // Refused before anything was read.
                  steps: askStepsStopped(),
                  answer: unavailable(reason),
                }
              : failed(current, errorCopy(result.error, ASK_COPY.failed)),
          );
          return;
        }
        const body = result.data as
          ReadableStream<Uint8Array> | null | undefined;
        if (!body) {
          update((current) => failed(current, ASK_COPY.failed));
          return;
        }

        const reader = body.getReader();
        const decoder = new TextDecoder();
        const frames = createAskStreamReader();
        let ended = false;
        while (!ended) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const event of frames.feed(
            decoder.decode(value, { stream: true }),
          )) {
            update((current) => applyAskEvent(current, event));
            if (
              event.type === "conversation" &&
              inFlight.current?.abort === abort
            ) {
              if (isChannel) {
                update((current) => ({
                  ...current,
                  conversationId: event.id,
                }));
              } else {
                // The thread the turn was kept in: the next question goes there.
                // One that started a new thread (the old one was deleted on
                // another device) moves the open thread to it.
                keepIn(event.id);
              }
              if (chapterId) {
                void queryClient.invalidateQueries({
                  queryKey: askHistoryKeys.chapter(chapterId),
                });
              }
            }
            if (
              event.type === "done" ||
              event.type === "proposal" ||
              event.type === "error"
            ) {
              ended = true;
            }
          }
        }
        if (ended) {
          void reader.cancel().catch(() => undefined);
        } else {
          // The connection closed before the server said how it ended.
          update((current) => failed(current, ASK_COPY.failed));
        }
      } catch {
        // An abort is this hook's own doing; anything else is the network.
        if (!abort.signal.aborted) {
          update((current) => failed(current, ASK_COPY.failed));
        }
      } finally {
        if (inFlight.current?.abort === abort) inFlight.current = null;
      }
    },
    [client, patch, queryClient, stop, write, writeChannel, keepIn, chapterId],
  );

  const ask = useCallback(
    (question: string, options?: AskOptions) => run(question, options),
    [run],
  );

  const retry = useCallback(
    (id: string, options?: AskOptions) => {
      // An older turn's Try again never abandons the turn being answered:
      // the member asked that one last, and it would vanish from the thread.
      const busy =
        latest.current.some(
          (exchange) => exchange.phase === "working" && exchange.id !== id,
        ) ||
        latestChannel.current.some(
          (exchange) => exchange.phase === "working" && exchange.id !== id,
        );
      const again =
        latest.current.find((exchange) => exchange.id === id) ??
        latestChannel.current.find((exchange) => exchange.id === id);
      return again && !busy
        ? run(
            again.question,
            // A suggestion asked again is still not the member's own words.
            again.suggested ? { ...options, suggested: true } : options,
            id,
          )
        : Promise.resolve();
    },
    [run],
  );

  const setProposal = useCallback(
    (id: string, proposal: ActResponse) =>
      patch(id, (current) => ({ ...current, proposal, resolution: null })),
    [patch],
  );

  const resolveProposal = useCallback(
    (id: string, resolution: AskProposalResolution) =>
      patch(id, (current) => ({ ...current, resolution })),
    [patch],
  );

  const resolveCard = useCallback(
    (id: string, suggestionId: string, end: AskCardEnd) =>
      patch(id, (current) => ({
        ...current,
        cards: { ...current.cards, [suggestionId]: end },
      })),
    [patch],
  );

  const dismissFromChannel = useCallback(
    (id: string) =>
      patch(id, (current) =>
        current.origin
          ? { ...current, origin: { ...current.origin, dismissed: true } }
          : current,
      ),
    [patch],
  );

  const removeConversation = useCallback(
    (deletedId: string) => {
      if (kept.current === deletedId) {
        reset();
      }
      if (
        latestChannel.current.some(
          (exchange) => exchange.conversationId === deletedId,
        )
      ) {
        writeChannel((current) =>
          current.filter((exchange) => exchange.conversationId !== deletedId),
        );
      }
    },
    [reset, writeChannel],
  );

  const threadWorking = exchanges.some(
    (exchange) => exchange.phase === "working",
  );
  const conversation: AskConversation = {
    exchanges,
    channelExchanges,
    working:
      threadWorking ||
      channelExchanges.some((exchange) => exchange.phase === "working"),
    threadWorking,
    ask,
    retry,
    setProposal,
    resolveProposal,
    resolveCard,
    dismissFromChannel,
    removeConversation,
    conversationId,
    open,
    stop,
    reset,
  };

  return { conversation, clearAll };
}
