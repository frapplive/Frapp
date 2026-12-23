"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { askPlainWords } from "@repo/chat-core/ask-markdown";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import {
  ASK_POST_COPY,
  askPostRestrictedList,
  can,
  type AskAnswer,
  type MentionPick,
} from "@repo/validation";
import { useAskThreadsHeld } from "./ask-threads";
import {
  askChannelPostOffer,
  useAskPostFlow,
  type AskPostFlow,
} from "./use-ask-post";
import {
  askTurnsInChannel,
  type AskExchange,
  type AskOptions,
  type AskTurnActions,
} from "./use-ask";
import { useMyPermissions } from "./use-user";

/**
 * The questions a member asked `@Frapp` from a channel, as that channel draws
 * them (#4713, #7370), shared by the new web and phone chats so neither
 * copies the other.
 *
 * Each channel's questions are one thread of the member's (#8548; Paul,
 * 2026-12-22: "keep building on it"): the next one goes into the thread
 * holding the newest answer still shown there, and one channel's never
 * carries another's (`forChannel`, `ask-thread-store.ts`).
 *
 * The turns change with every piece of an answer that arrives. A channel must
 * not redraw for each one: it reads which turns are in it and where
 * (`useChannelAskPlaces`), which a streamed answer does not change, and each
 * turn's row reads its own turn (`useAskTurnIn`). The turns sit in a small
 * store outside React's render path for that.
 */

/** A turn as a channel places it: which one, and where it was asked. */
export type AskChannelPlace = Pick<AskExchange, "id" | "origin">;

/** The turns asked from channels, outside React's render path. */
export interface AskTurnsStore {
  subscribe: (listener: () => void) => () => void;
  get: () => readonly AskExchange[];
  set: (exchanges: readonly AskExchange[]) => void;
}

export const NO_ASK_TURNS: readonly AskExchange[] = [];
const NO_PLACES: readonly AskChannelPlace[] = [];

export function createAskTurnsStore(): AskTurnsStore {
  let turns = NO_ASK_TURNS;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => turns,
    set: (next) => {
      if (next === turns) return;
      turns = next;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * The turns asked in `channelId` and still shown there, oldest first, as
 * places. `was` comes back as it is while no turn was added, dismissed or
 * asked again, so a reader keyed on it does not redraw for a streamed word.
 */
export function askChannelPlaces(
  exchanges: readonly AskExchange[],
  channelId: string | null | undefined,
  was: readonly AskChannelPlace[],
): readonly AskChannelPlace[] {
  const now = askTurnsInChannel(exchanges, channelId);
  const same =
    was.length === now.length &&
    now.every(
      (turn, i) => was[i]!.id === turn.id && was[i]!.origin === turn.origin,
    );
  if (same) return was;
  return now.length === 0
    ? NO_PLACES
    : now.map(({ id, origin }) => ({ id, origin }));
}

const subscribeToNothing = () => () => {};

/** {@link askChannelPlaces}, read from `store` and kept stable. */
export function useChannelAskPlaces(
  store: AskTurnsStore | null,
  channelId: string | null | undefined,
): readonly AskChannelPlace[] {
  const last = useRef(NO_PLACES);
  const read = useCallback(() => {
    last.current = askChannelPlaces(
      store?.get() ?? NO_ASK_TURNS,
      channelId,
      last.current,
    );
    return last.current;
  }, [store, channelId]);
  return useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    read,
    () => NO_PLACES,
  );
}

/** One turn, redrawn as its answer arrives. */
export function useAskTurnIn(
  store: AskTurnsStore | null,
  id: string | null,
): AskExchange | null {
  const read = useCallback(
    () =>
      id === null
        ? null
        : (store?.get().find((turn) => turn.id === id) ?? null),
    [store, id],
  );
  return useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    read,
    () => null,
  );
}

/** An answer with nothing to post, for the flow while no turn is staged. */
const NOTHING_TO_POST: Pick<AskAnswer, "report_receipt" | "read_chat"> = {
  report_receipt: null,
  read_chat: false,
};

/**
 * "Post for everyone here" for one channel, staged in its composer
 * (#7370). Pressing the action under a turn (`stage`) asks the server who
 * else here could open what it drew on (`flow.stage` "checking", said on the
 * action); the answer then waits over the field, with the warning when there
 * is one, and the composer's Send posts it (`flow.confirm`). One answer
 * waits at a time: staging another drops the first. A check that fails puts
 * the action back with why (`askTurnPostState`). Once posted, the turn is
 * taken out of the channel (it stays in its thread) and `posted` counts up.
 *
 * The same object comes back while nothing about the post changes, so a
 * turn's row reading it doesn't redraw as the member types.
 */
export interface AskPostStage {
  /** The turn being checked, waiting, or posted; null with none. */
  turnId: string | null;
  /** The turn, as it stands, while one is staged. */
  turn: AskExchange | null;
  flow: AskPostFlow;
  /** How many answers this stage has posted: a post that landed. */
  posted: number;
  stage: (turnId: string) => void;
  cancel: () => void;
}

export function useAskPostStage({
  channelId,
  store,
  dismiss,
}: {
  channelId: string;
  store: AskTurnsStore | null;
  /** Takes a turn out of the channel (`ChannelAskCore.conversation`). */
  dismiss: (turnId: string) => void;
}): AskPostStage {
  // A new object each time a turn is staged, so staging the same turn again
  // checks it again.
  const [staged, setStaged] = useState<{ id: string } | null>(null);
  const [posted, setPosted] = useState(0);
  const turn = useAskTurnIn(store, staged?.id ?? null);
  const offer = turn ? askChannelPostOffer(turn) : null;
  const answer = offer?.kind === "post" ? offer.answer : NOTHING_TO_POST;
  const stagedId = staged?.id ?? null;
  const flow = useAskPostFlow({
    channelId,
    answer,
    onPosted: useCallback(() => {
      if (stagedId === null) return;
      setStaged(null);
      setPosted((count) => count + 1);
      dismiss(stagedId);
    }, [stagedId, dismiss]),
  });
  const { start, confirm, cancel: cancelFlow } = flow;
  // The check starts once the flow holds this turn's answer: a render after
  // `stage`, since the flow reads the answer it was last given.
  const startedFor = useRef<{ id: string } | null>(null);
  useEffect(() => {
    if (!staged || startedFor.current === staged || answer === NOTHING_TO_POST)
      return;
    startedFor.current = staged;
    start();
  }, [staged, answer, start]);
  // A staged turn that left the channel (dismissed, asked again, another
  // conversation) takes the strip with it.
  if (staged && (!turn || turn.origin?.dismissed || offer?.kind !== "post")) {
    setStaged(null);
  }
  const stage = useCallback(
    (turnId: string) => {
      cancelFlow();
      setStaged({ id: turnId });
    },
    [cancelFlow],
  );
  const cancel = useCallback(() => {
    cancelFlow();
    setStaged(null);
  }, [cancelFlow]);
  const shownTurn = staged ? turn : null;
  const { stage: phase, restricted, changed } = flow;
  // A check that failed is about the turn it was for: no turn, no failure.
  const failure = staged ? flow.failure : null;
  return useMemo(
    () => ({
      turnId: stagedId,
      turn: shownTurn,
      flow: {
        stage: phase,
        restricted,
        changed,
        failure,
        start,
        confirm,
        cancel: cancelFlow,
      },
      posted,
      stage,
      cancel,
    }),
    [
      stagedId,
      shownTurn,
      phase,
      restricted,
      changed,
      failure,
      start,
      confirm,
      cancelFlow,
      posted,
      stage,
      cancel,
    ],
  );
}

/**
 * What a turn's row offers about posting, read off the conversation's stage
 * (#7370), the same on web and the phone:
 *
 * - `post`: the action, with the last check's failure beside it if it failed.
 * - `checking`: "Checking who can open the sources", in the action's place.
 * - `waiting`: nothing; the answer waits in the composer, with its ×.
 * - `stays`: no action, and `reason` in its place.
 * - `none`: nothing to post.
 */
export type AskTurnPostState =
  | { kind: "post" }
  | { kind: "checking" }
  | { kind: "waiting" }
  | { kind: "stays"; reason: string }
  | { kind: "none" };

export function askTurnPostState(
  exchange: AskExchange,
  stage: AskPostStage | null,
): AskTurnPostState {
  const offer = askChannelPostOffer(exchange);
  if (offer.kind === "stays") return offer;
  if (offer.kind === "none" || !stage) return { kind: "none" };
  if (stage.turnId !== exchange.id) return { kind: "post" };
  switch (stage.flow.stage) {
    case "checking":
      return { kind: "checking" };
    case "confirm":
    case "posting":
      return { kind: "waiting" };
    case "idle":
      // The check failed (or hasn't started): the action is back.
      return { kind: "post" };
  }
}

/** The answer's first line of words, for the strip it waits in. */
export function askStagedLine(answer: AskAnswer | null | undefined): string {
  const words = answer ? askPlainWords(answer) : "";
  return (
    words
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  );
}

/** What a composer draws and does for an answer waiting in it. */
export interface AskPostInComposer {
  /** Under the answer's line: what posting does and what not everyone can open. */
  lines: readonly string[];
  warned: boolean;
  posting: boolean;
  /** Posts it, and once posted sends `note` as a message after it. */
  post: (note: string, mentionPicks: MentionPick[]) => void;
}

/**
 * "Post for everyone here" wired to a conversation's composer
 * (#7370), the same on web and the phone. Once the check comes back the
 * answer waits in the strip as `target` "ask" (`setTarget`); the strip's ×
 * (`cancel`), or another strip taking its place, drops it; and Send posts
 * it. Only once it has posted does `sendNote` send what was written with it
 * as a message after the card, the way Forward's note goes, and
 * `clearDraft` empty the box. A post that stops (refused, changed, given
 * up) sends nothing, and the words stay in the box.
 */
export function useAskPostInComposer({
  stage,
  target,
  setTarget,
  sendNote,
  clearDraft,
}: {
  stage: AskPostStage;
  target: ComposerTarget | null;
  setTarget: (target: ComposerTarget | null) => void;
  sendNote: (note: string, mentionPicks: MentionPick[]) => void;
  clearDraft: () => void;
}): { askPost: AskPostInComposer | null; cancel: () => void } {
  const { flow, turn } = stage;
  const waiting =
    turn && (flow.stage === "confirm" || flow.stage === "posting")
      ? turn
      : null;
  const waitingId = waiting?.id ?? null;
  const [shown, setShown] = useState<string | null>(null);
  // The strip follows the answer waiting: set as the check comes back,
  // cleared once it is posted or dropped. During render, as React's
  // "adjusting state when a prop changes" does, so the two never disagree
  // for a frame.
  if (waitingId !== shown) {
    setShown(waitingId);
    if (waiting) {
      setTarget({
        kind: "ask",
        turnId: waiting.id,
        question: waiting.question,
        text: askStagedLine(waiting.answer),
      });
    } else if (target?.kind === "ask") {
      setTarget(null);
    }
  }
  // Another target (a reply, an edit, a forward) took the answer's place.
  // One already being posted is let finish: the post can't be called back.
  const cancelStage = stage.cancel;
  const replaced =
    waitingId !== null &&
    shown === waitingId &&
    target?.kind !== "ask" &&
    flow.stage !== "posting";
  const note = useRef<{ text: string; picks: MentionPick[] } | null>(null);
  useEffect(() => {
    if (!replaced) return;
    note.current = null;
    cancelStage();
  }, [replaced, cancelStage]);
  const latest = useRef({ sendNote, clearDraft });
  useEffect(() => {
    latest.current = { sendNote, clearDraft };
  });
  // Posted: the note goes after the card, once, and the box empties.
  const postedWas = useRef(stage.posted);
  useEffect(() => {
    if (postedWas.current === stage.posted) return;
    postedWas.current = stage.posted;
    const written = note.current;
    note.current = null;
    if (!written) return;
    latest.current.clearDraft();
    if (written.text.trim()) {
      latest.current.sendNote(written.text, written.picks);
    }
  }, [stage.posted]);
  // Given up any other way (the turn dismissed, asked again): nothing goes.
  useEffect(() => {
    if (stage.turnId === null) note.current = null;
  }, [stage.turnId]);
  const { confirm } = flow;
  const post = useCallback(
    (text: string, picks: MentionPick[]) => {
      note.current = { text, picks };
      confirm();
    },
    [confirm],
  );
  const cancel = useCallback(() => {
    note.current = null;
    cancelStage();
    setTarget(null);
  }, [cancelStage, setTarget]);
  if (!waiting) return { askPost: null, cancel };
  const warned = flow.restricted.length > 0;
  const lines = [
    flow.changed ? ASK_POST_COPY.changed : null,
    ASK_POST_COPY.confirm,
    warned
      ? `${ASK_POST_COPY.warning}: ${askPostRestrictedList(flow.restricted)}.`
      : null,
  ].filter((line): line is string => Boolean(line));
  return {
    askPost: { lines, warned, posting: flow.stage === "posting", post },
    cancel,
  };
}

/**
 * What a channel needs to ask Frapp from its composer and to draw what was
 * asked (#4713, #7370), held once above a tree's chat by its bridge (web's
 * `AskHost`, the phone's `FrappShell`), so a streamed answer redraws only
 * the rows reading its turn, never the conversation around them.
 */
export interface ChannelAskCore {
  /**
   * The channels whose last question is still being answered: a second one
   * there waits its turn. Another channel's does not.
   */
  busyChannels: ReadonlySet<string>;
  /** Asks from a channel's composer, in that channel's thread. */
  send: (ask: {
    channelId: string;
    /** For the chip the turn carries; null in a direct conversation. */
    channelName: string | null;
    question: string;
    /** The key of the channel's newest message. */
    after: string | null;
  }) => void;
  /** `harder` asks it again with more effort: Think harder. */
  retry: (id: string, harder?: boolean) => void;
  conversation: AskTurnActions;
}

/**
 * The one place both trees' bridges ask and read a channel's questions from.
 * `enabled` is whether this member has Ask: without it the store holds no
 * turns and `core` is null. `gate` is the tree's consent prompt (Meet Frapp
 * Intelligence). Each question is kept in the member's threads (#8548), for
 * them alone: nothing about it is sent to the channel.
 */
export function useChannelAskCore({
  enabled,
  gate,
}: {
  enabled: boolean;
  gate: () => Promise<boolean>;
}): { store: AskTurnsStore; core: ChannelAskCore | null } {
  const { store: threads, ask, retry, actions } = useAskThreadsHeld();
  const permissions = useMyPermissions().data?.permissions;
  const mayAct = !!permissions && can("ai:act", permissions);
  const [store] = useState(createAskTurnsStore);
  // Straight from one store to the other, so an answer streaming in never
  // renders the bridge this is called from; before paint, so a question's
  // row is there in the frame its words leave the composer.
  useLayoutEffect(() => {
    const copy = () =>
      store.set(enabled ? threads.channelTurns() : NO_ASK_TURNS);
    copy();
    return threads.subscribe(copy);
  }, [store, enabled, threads]);
  const busyChannels = useSyncExternalStore(
    threads.subscribe,
    threads.busyChannels,
    threads.busyChannels,
  );
  const options = useCallback(
    (): AskOptions => ({ actions: mayAct, gate, save: true }),
    [mayAct, gate],
  );
  const send = useCallback<ChannelAskCore["send"]>(
    ({ channelId, channelName, question, after }) => {
      const thread = threads.forChannel(
        channelId,
        channelName ? { kind: "channel", id: channelId } : null,
      );
      void ask(thread, question, {
        ...options(),
        channelId,
        channelName,
        afterMessage: after,
      });
    },
    [threads, ask, options],
  );
  const retryTurn = useCallback(
    (id: string, harder?: boolean) =>
      void retry(id, harder ? { ...options(), effort: "more" } : options()),
    [retry, options],
  );
  const core = useMemo<ChannelAskCore | null>(
    () =>
      enabled
        ? { busyChannels, send, retry: retryTurn, conversation: actions }
        : null,
    [enabled, busyChannels, send, retryTurn, actions],
  );
  return { store, core };
}
