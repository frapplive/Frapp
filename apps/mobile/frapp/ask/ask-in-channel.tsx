import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { StyleSheet, Text, View } from "react-native";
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
import { ASK_COPY, ASK_POST_COPY, type AskAccess } from "@repo/validation";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { Crest } from "@repo/ui/phone/crest";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Symbol } from "@repo/ui/phone/symbol";
import { useMayAsk } from "./ask-access";
import { AskTurn } from "./ask-answer";
import {
  AskOpenersProvider,
  type AskOpeners,
  sayCantOpenSource,
} from "./ask-sources";
import { useMeetGate } from "./meet-sheet";
import { FrappIntelligenceMark } from "./wordmark";

/**
 * `@Frapp` in a channel of the phone's new chat, answered to the asker alone
 * (#4713; 3E9, #7370; R11Phones frame 5). Web's twin is
 * `apps/web/frapp/ask/ask-in-channel.tsx`, which says why it is drawn this
 * way. Today's phone does the same in `components/ask/ask-in-channel.tsx`,
 * which this replaces for the new look.
 *
 * The turns asked in a channel are one of the member's threads
 * (`AskThreadsHost`), so a follow-up here builds on the last answer and the
 * thread is in their list too (#8548); none is ever a row of the channel's
 * messages. What asking needs is held once above the new tree's screens
 * (`ChannelAskBridge`, in `FrappShell`), as web's `AskHost` holds it: a
 * thread changes with every word an answer streams, and a channel's screen
 * that read it would redraw whole for each one. The screen reads only
 * what doesn't change as an answer streams (`useChannelAsk`), and each
 * turn's row reads its own turn (`@repo/hooks` `ask-channel-turns`).
 */
const AccessContext = createContext<AskAccess>("no");
const StoreContext = createContext<AskTurnsStore | null>(null);
const CoreContext = createContext<ChannelAskCore | null>(null);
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
  const { ensureConsent, consentSheet } = useMeetGate();
  const { store, core } = useChannelAskCore({ enabled, gate: ensureConsent });
  const sources = useAskSourceOpener(sayCantOpenSource);
  const openSource = sources.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: sources.openingKey,
    }),
    [openSource, sources.openingKey],
  );
  return (
    <AccessContext value={access}>
      <StoreContext value={store}>
        <CoreContext value={core}>
          <AskOpenersProvider value={openers}>
            {children}
            {enabled ? consentSheet : null}
          </AskOpenersProvider>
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

/**
 * Asking from one channel's screen (#7370). `channelName` is what the
 * question's chip says it was asked in: null in a direct conversation, which
 * has no name of its own.
 */
export function useChannelAsk(
  channelId: string,
  channelName: string | null,
): ChannelAsk {
  const access = useContext(AccessContext);
  const store = useContext(StoreContext);
  const core = useContext(CoreContext);
  const coreSend = core?.send;
  const dismissTurn = core?.conversation.dismissFromChannel;
  const send = useMemo(
    () =>
      coreSend
        ? (question: string, after: string | null) =>
            coreSend({ channelId, channelName, question, after })
        : null,
    [coreSend, channelId, channelName],
  );
  const dismiss = useCallback((id: string) => dismissTurn?.(id), [dismissTurn]);
  return {
    access,
    send,
    busy: core?.busyChannels.has(channelId) ?? false,
    store,
    dismiss,
  };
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
 * One turn, drawn among a channel's messages for the member who asked it: a
 * dark card across the messages' width in Frapp's gold light, its name and
 * "Only you can see this", then the turn as the Ask page draws it, with Post
 * for everyone here under it. Its X takes it out of the channel once it is
 * answered; it stays in the member's threads.
 */
const ChannelAskTurn = memo(function ChannelAskTurn({ id }: { id: string }) {
  const core = useContext(CoreContext);
  const stage = useContext(StageContext);
  const exchange = useAskTurnIn(useContext(StoreContext), id);
  if (!core || !exchange) return null;
  return (
    <View testID={`ask-channel-turn-${exchange.id}`} style={styles.frame}>
      <View style={styles.head}>
        <View
          style={styles.names}
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${ASK_COPY.name}. ${ASK_COPY.only_you}.`}
        >
          <View style={styles.name}>
            <Crest />
            <FrappIntelligenceMark size="body" />
          </View>
          <View style={styles.private}>
            <Symbol name="lock" size="small" tint={color.textMuted} />
            <Text style={styles.caption}>{ASK_COPY.only_you}</Text>
          </View>
        </View>
        {exchange.phase === "working" ? null : (
          <View style={styles.dismiss}>
            <IconButton
              symbol="close"
              label={ASK_COPY.dismiss}
              hint="Takes this answer out of the channel. It stays in Frapp Intelligence."
              onPress={() => core.conversation.dismissFromChannel(exchange.id)}
            />
          </View>
        )}
      </View>
      <AskTurn
        here={exchange.origin?.channelId}
        exchange={exchange}
        cards={core.conversation}
        busy={
          exchange.phase !== "working" &&
          core.busyChannels.has(exchange.origin?.channelId ?? "")
        }
        onRetry={() => core.retry(exchange.id)}
        onThinkHarder={() => core.retry(exchange.id, true)}
        onAnswerConsent={() => core.retry(exchange.id)}
      />
      {exchange.phase === "working" ? null : (
        <PostTurn exchange={exchange} stage={stage} />
      )}
    </View>
  );
});

/** Posts a finished turn for everyone here, for an answer that can be. */
function PostTurn({
  exchange,
  stage,
}: {
  exchange: AskExchange;
  stage: AskPostStage | null;
}) {
  const state = askTurnPostState(exchange, stage);
  if (state.kind === "post" && stage) {
    return (
      <View style={styles.post}>
        <Button
          label={ASK_POST_COPY.action}
          onPress={() => stage.stage(exchange.id)}
        />
      </View>
    );
  }
  const why =
    state.kind === "checking"
      ? ASK_POST_COPY.checking
      : state.kind === "stays"
        ? state.reason
        : null;
  return why ? (
    <Text accessibilityLiveRegion="polite" style={styles.caption}>
      {why}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  frame: {
    // The messages' own inset, so it spans their width.
    marginHorizontal: size.screenInset,
    marginVertical: space[2],
    gap: space[3],
    borderRadius: radius.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.houseGoldLine,
    backgroundColor: color.pane,
    ...elevation("askGlow"),
    paddingHorizontal: space[4],
    paddingVertical: space[3.5],
  },
  head: { flexDirection: "row", alignItems: "flex-start" },
  // Its picture stands on the name's line and the card's edge.
  dismiss: { marginTop: -space[2.5], marginRight: -space[2.5] },
  names: { flex: 1, gap: space[1] },
  name: { flexDirection: "row", alignItems: "center", gap: space[2] },
  private: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  caption: { ...text("meta"), color: color.textMuted },
  post: { flexDirection: "row" },
});
