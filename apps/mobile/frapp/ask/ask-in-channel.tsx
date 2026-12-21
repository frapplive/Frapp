import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  askTurnPostState,
  placeAskTurns,
  useAskTurnIn,
  useChannelAskCore,
  useChannelAskPlaces,
  type AskChannelPlace,
  type AskExchange,
  type AskPostStage,
  type AskTurnsStore,
  type ChannelAskCore,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_POST_COPY,
  ASK_SOURCE_OPEN_FAILED,
  type AskAccess,
} from "@repo/validation";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { touchReach } from "../ui/touch";
import { Wordmark } from "../ui/wordmark";
import { useKeptAskDraft, useMayAsk } from "./ask-access";
import { AskTurn } from "./ask-answer";
import { AskOpenBridgeContext, type AskOpenBridge } from "./ask-open-context";
import { AskOpenersProvider, type AskOpeners } from "./ask-sources";
import { useMeetGate } from "./meet-sheet";

/**
 * `@Frapp` in a channel of the phone's new chat, answered to the asker alone
 * (#4713; 3E9, #7370; R11Phones frame 5). Web's twin is
 * `apps/web/frapp/ask/ask-in-channel.tsx`, which says why it is drawn this
 * way. Today's phone does the same in `components/ask/ask-in-channel.tsx`,
 * which this replaces for the new look.
 *
 * Each `@Frapp` question is kept as its own thread (`ai_ask_conversations`),
 * held apart from the open thread on Ask's page (`AskConversationHost`); it
 * is never a row of the channel's messages. What asking needs is held once
 * above the new tree's screens (`ChannelAskBridge`, in `FrappShell`), as
 * web's `AskHost` holds it: the conversation changes with every word an
 * answer streams, and a channel's screen that read it would redraw whole
 * for each one. The screen reads only what doesn't change as an answer
 * streams (`useChannelAsk`), and each turn's row reads its own turn
 * (`@repo/hooks` `ask-channel-turns`).
 */
const AccessContext = createContext<AskAccess>("no");
const StoreContext = createContext<AskTurnsStore | null>(null);
const CoreContext = createContext<ChannelAskCore | null>(null);
/** A source of this turn's didn't open: its owner's id. */
const FailedContext = createContext<string | null>(null);
/** The channel's "Post for everyone here", given by its screen. */
const StageContext = createContext<AskPostStage | null>(null);

/**
 * Holds what every channel needs to ask Frapp and to draw what was asked.
 * Always the same providers, so the screens under it never remount when
 * whether the member has Ask comes in; without Ask they read `null`.
 */
export function ChannelAskBridge({ children }: { children: ReactNode }) {
  const access = useMayAsk();
  const enabled = access === "yes";
  const { keepDraft } = useKeptAskDraft();
  const { ensureConsent, consentSheet } = useMeetGate();
  const { store, core } = useChannelAskCore({ enabled, gate: ensureConsent });
  const sources = useAskSourceOpener();
  const openSource = sources.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: sources.openingKey,
    }),
    [openSource, sources.openingKey],
  );
  const bridge = useMemo<AskOpenBridge>(
    () => ({
      access,
      startNewThread: () => {
        if (core && !core.busy) core.conversation.reset();
      },
      openThread: (chat) => core?.conversation.open(chat),
      keepDraft,
    }),
    [access, core, keepDraft],
  );
  return (
    <AccessContext value={access}>
      <StoreContext value={store}>
        <CoreContext value={core}>
          <AskOpenBridgeContext value={bridge}>
            <FailedContext value={sources.failedOwner}>
              <AskOpenersProvider value={openers}>
                {children}
                {enabled ? consentSheet : null}
              </AskOpenersProvider>
            </FailedContext>
          </AskOpenBridgeContext>
        </CoreContext>
      </StoreContext>
    </AccessContext>
  );
}

/** What a channel's screen needs to ask Frapp from its composer. */
export interface ChannelAsk {
  /** Whether this member has Ask, for the composer's `@Frapp` reading. */
  access: AskAccess;
  /** Asking from here; null without Ask. `after` is the newest message's key. */
  send: ((question: string, after: string | null) => void) | null;
  busy: boolean;
  /** The turns, for the screen's post stage. */
  store: AskTurnsStore | null;
  dismiss: (id: string) => void;
}

/** Asking from one channel's screen (#7370). */
export function useChannelAsk(channelId: string): ChannelAsk {
  const access = useContext(AccessContext);
  const store = useContext(StoreContext);
  const core = useContext(CoreContext);
  const coreSend = core?.send;
  const dismissTurn = core?.conversation.dismissFromChannel;
  const send = useMemo(
    () =>
      coreSend
        ? (question: string, after: string | null) =>
            coreSend(channelId, question, after)
        : null,
    [coreSend, channelId],
  );
  const dismiss = useCallback((id: string) => dismissTurn?.(id), [dismissTurn]);
  return { access, send, busy: core?.busy ?? false, store, dismiss };
}

/**
 * Starts a new thread for a way in to Frapp Intelligence (#8548), without
 * ever dropping a question that is still being answered. Returns a no-op
 * outside `ChannelAskBridge` (isolated screen tests).
 */
export function useStartNewAskThread(): () => void {
  const core = useContext(CoreContext);
  return useCallback(() => {
    if (core && !core.busy) core.conversation.reset();
  }, [core]);
}

/** Opens a saved thread into the shared Ask conversation (#8548). */
export function useOpenAskThread(): ((chat: Parameters<ChannelAskCore["conversation"]["open"]>[0]) => void) | null {
  const core = useContext(CoreContext);
  return core?.conversation.open ?? null;
}

/**
 * Gives a channel's turns its "Post for everyone here". Always rendered by
 * the screen, so the timeline under it keeps its place.
 */
export function ChannelAskStage({
  stage,
  children,
}: {
  stage: AskPostStage | null;
  children: ReactNode;
}) {
  return <StageContext value={stage}>{children}</StageContext>;
}

const NO_PLACES = new Map<string, AskChannelPlace[]>();
const PlacementContext =
  createContext<ReadonlyMap<string, AskChannelPlace[]>>(NO_PLACES);

/**
 * Places the channel's turns among the timeline's rows (`placeAskTurns`),
 * for each row's `AskTurnsUnder` to read. `rows` are oldest first.
 * The placement changes only when a turn is added or dismissed, or rows
 * change, never for a streamed word.
 */
export function AskPlacement({
  channelId,
  rows,
  children,
}: {
  channelId: string;
  rows: readonly { key: string; at: string }[];
  children: ReactNode;
}) {
  const places = useChannelAskPlaces(useContext(StoreContext), channelId);
  const placed = useMemo(
    () => (places.length > 0 ? placeAskTurns(rows, places) : NO_PLACES),
    [rows, places],
  );
  return <PlacementContext value={placed}>{children}</PlacementContext>;
}

/**
 * The turns drawn under one row, or above them all
 * (`ASK_TURNS_ABOVE_ALL`). Inside the row's own cell, so on the inverted
 * list a turn stays under its message as new ones arrive below it.
 */
export function AskTurnsUnder({ rowKey }: { rowKey: string }) {
  const turns = useContext(PlacementContext).get(rowKey);
  if (!turns || turns.length === 0) return null;
  return (
    <>
      {turns.map((turn) => (
        <ChannelAskTurn key={turn.id} id={turn.id} />
      ))}
    </>
  );
}

/**
 * One turn, drawn among a channel's messages for the member who asked it
 * (R11Phones frame 5): a dashed frame of the house gold across the
 * messages' width, the crest, "Frapp Intelligence" and "Only you can see
 * this", the question quoted, then the answer, with Post for everyone here
 * and Dismiss under it.
 */
export const ChannelAskTurn = memo(function ChannelAskTurn({
  id,
}: {
  id: string;
}) {
  const core = useContext(CoreContext);
  const stage = useContext(StageContext);
  const failedOwner = useContext(FailedContext);
  const exchange = useAskTurnIn(useContext(StoreContext), id);
  if (!core || !exchange) return null;
  return (
    <View testID={`ask-channel-turn-${exchange.id}`} style={styles.frame}>
      <View
        style={styles.head}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${ASK_COPY.name}. ${ASK_COPY.only_you}.`}
      >
        <Wordmark role="body" />
        <Text style={styles.caption}>{ASK_COPY.only_you}</Text>
      </View>
      {/* The member's own words: no message of theirs was posted. */}
      <View style={styles.quote}>
        <Text style={styles.question}>{exchange.question}</Text>
      </View>
      <AskTurn
        quoted
        exchange={exchange}
        cards={core.conversation}
        busy={core.busy && exchange.phase !== "working"}
        onRetry={() => core.retry(exchange.id)}
        onThinkHarder={() => core.retry(exchange.id, true)}
        onAnswerConsent={() => core.retry(exchange.id)}
      />
      {failedOwner === exchange.id ? (
        <Text accessibilityLiveRegion="polite" style={styles.caption}>
          {ASK_SOURCE_OPEN_FAILED}
        </Text>
      ) : null}
      {exchange.phase !== "working" ? (
        <TurnActions
          exchange={exchange}
          stage={stage}
          onDismiss={() => core.conversation.dismissFromChannel(exchange.id)}
        />
      ) : null}
    </View>
  );
});

/**
 * What the asker can do with a finished turn: post it for everyone here,
 * for an answer that can be, and take it out of the channel.
 */
function TurnActions({
  exchange,
  stage,
  onDismiss,
}: {
  exchange: AskExchange;
  stage: AskPostStage | null;
  onDismiss: () => void;
}) {
  const state = askTurnPostState(exchange, stage);
  const error = state.kind === "post" ? state.error : null;
  return (
    <View style={styles.actionsWrap}>
      <View style={styles.actions}>
        {state.kind === "checking" ? (
          <Text accessibilityLiveRegion="polite" style={styles.caption}>
            {ASK_POST_COPY.checking}
          </Text>
        ) : state.kind === "post" && stage ? (
          <Button
            size="base"
            label={ASK_POST_COPY.action}
            onPress={() => stage.stage(exchange.id)}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ASK_COPY.dismiss}
          accessibilityHint="Takes this answer out of the channel. It stays in Frapp Intelligence."
          hitSlop={touchReach(20)}
          onPress={onDismiss}
        >
          <Text style={styles.caption}>{ASK_COPY.dismiss}</Text>
        </Pressable>
      </View>
      {state.kind === "stays" ? (
        <Text style={styles.caption}>{state.reason}</Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    // The messages' own inset, so it spans their width (R11Phones frame 5).
    marginHorizontal: size.screenInset,
    marginTop: space[1.5],
    marginBottom: space[0.5],
    gap: space[2],
    borderRadius: radius.group,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.houseGoldLine,
    backgroundColor: color.houseGoldPrivate,
    paddingHorizontal: space[3.5],
    paddingVertical: space[3],
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[2],
  },
  caption: { ...text("meta"), color: color.textMuted },
  error: { ...text("meta"), color: color.bad },
  quote: {
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingLeft: space[2.5],
  },
  question: { ...text("meta"), color: color.textMuted },
  actionsWrap: { gap: space[1] },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[4],
  },
});
