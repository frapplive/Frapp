"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { askPlainWords } from "@repo/chat-core/ask-markdown";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import {
  ASK_POST_COPY,
  askPostRestrictedList,
  type AskAnswer,
  type MentionPick,
} from "@repo/validation";
import {
  askChannelPostOffer,
  useAskPostFlow,
  type AskPostFlow,
} from "./use-ask-post";
import { askTurnsInChannel, type AskExchange } from "./use-ask";

/**
 * The turns of the one Ask conversation a channel draws (#4713, #7370),
 * shared by the new web and phone chats so neither copies the other.
 *
 * The conversation changes with every piece of an answer that arrives, from
 * any door. A channel must not redraw for each one: it reads which turns are
 * in it and where (`useChannelAskPlaces`), which a streamed answer does not
 * change, and each turn's row reads its own turn (`useAskTurnIn`). The turns
 * sit in a small store outside React's render path for that.
 */

/** A turn as a channel places it: which one, and where it was asked. */
export type AskChannelPlace = Pick<AskExchange, "id" | "origin">;

/** The conversation's turns, outside React's render path. */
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

/** One turn of the conversation, redrawn as its answer arrives. */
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
 * "Post for everyone here" for one channel, staged in its composer's strip
 * (#7370). Pressing the action under a turn (`stage`) asks the server who
 * else here could open what it drew on (`flow.stage` "checking", said on the
 * action); the answer then waits over the field, with the warning when there
 * is one, and the composer's Send posts it (`flow.confirm`). One answer
 * waits at a time: staging another drops the first. Once posted, the turn
 * is taken out of the channel (it stays in Ask) and `onPosted` runs.
 */
export interface AskPostStage {
  /** The turn being checked, waiting, or posted; null with none. */
  turnId: string | null;
  /** The turn, as it stands, while one is staged. */
  turn: AskExchange | null;
  flow: AskPostFlow;
  stage: (turnId: string) => void;
  cancel: () => void;
}

export function useAskPostStage({
  channelId,
  store,
  dismiss,
  onPosted,
}: {
  channelId: string;
  store: AskTurnsStore | null;
  /** Takes a turn out of the channel (`useAsk().dismissFromChannel`). */
  dismiss: (turnId: string) => void;
  onPosted?: (turnId: string) => void;
}): AskPostStage {
  // A new object each time a turn is staged, so staging the same turn again
  // checks it again.
  const [staged, setStaged] = useState<{ id: string } | null>(null);
  const turn = useAskTurnIn(store, staged?.id ?? null);
  const offer = turn ? askChannelPostOffer(turn) : null;
  const answer = offer?.kind === "post" ? offer.answer : NOTHING_TO_POST;
  const posted = useRef(onPosted);
  useEffect(() => {
    posted.current = onPosted;
  });
  const stagedId = staged?.id ?? null;
  const flow = useAskPostFlow({
    channelId,
    answer,
    onPosted: useCallback(() => {
      if (stagedId === null) return;
      setStaged(null);
      dismiss(stagedId);
      posted.current?.(stagedId);
    }, [stagedId, dismiss]),
  });
  const { start, cancel: cancelFlow } = flow;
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
  return { turnId: stagedId, turn: staged ? turn : null, flow, stage, cancel };
}

/** The answer's first line of words, for the strip it waits in. */
export function askStagedLine(answer: AskAnswer | null | undefined): string {
  const words = askPlainWords(answer?.text ?? "");
  return (
    words
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  );
}

/** What a composer draws and does for an answer waiting in its strip. */
export interface AskPostInComposer {
  /** Under the answer's line: what posting does, what not everyone can open, why it stopped. */
  lines: readonly string[];
  warned: boolean;
  posting: boolean;
  /** Posts it, and once posted sends `note` as a message after it. */
  post: (note: string, mentionPicks: MentionPick[]) => void;
}

/**
 * "Post for everyone here" wired to a conversation's composer strip
 * (#7370), the same on web and the phone. Once the check comes back the
 * answer waits in the strip as `target` "ask" (`setTarget`); the strip's ×
 * (`cancel`), or another strip taking its place, drops it; and Send posts
 * it, then `sendNote` sends what was written with it as a message after the
 * card, the way Forward's note goes.
 */
export function useAskPostInComposer({
  stage,
  target,
  setTarget,
  sendNote,
}: {
  stage: AskPostStage;
  target: ComposerTarget | null;
  setTarget: (target: ComposerTarget | null) => void;
  sendNote: (note: string, mentionPicks: MentionPick[]) => void;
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
  // Another strip (a reply, an edit, a forward) took the answer's place.
  const cancelStage = stage.cancel;
  const replaced =
    waitingId !== null && shown === waitingId && target?.kind !== "ask";
  useEffect(() => {
    if (replaced) cancelStage();
  }, [replaced, cancelStage]);
  const note = useRef<{ text: string; picks: MentionPick[] } | null>(null);
  const noteSender = useRef(sendNote);
  useEffect(() => {
    noteSender.current = sendNote;
  });
  // Posted: the note goes after the card, once.
  const postedRef = useRef(stage.turnId);
  useEffect(() => {
    const was = postedRef.current;
    postedRef.current = stage.turnId;
    if (was !== null && stage.turnId === null && note.current) {
      const { text, picks } = note.current;
      note.current = null;
      if (text.trim()) noteSender.current(text, picks);
    }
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
    flow.error,
  ].filter((line): line is string => Boolean(line));
  return {
    askPost: { lines, warned, posting: flow.stage === "posting", post },
    cancel,
  };
}
