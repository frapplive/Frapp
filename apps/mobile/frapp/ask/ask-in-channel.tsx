import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  askChannelPostOffer,
  createAskTurnsStore,
  NO_ASK_TURNS,
  placeAskTurns,
  useAsk,
  useAskTurnIn,
  useChannelAskPlaces,
  useMyPermissions,
  type AskChannelPlace,
  type AskExchange,
  type AskOptions,
  type AskPostStage,
  type AskTurnsStore,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  ASK_SOURCE_OPEN_FAILED,
  can,
  type AskAccess,
} from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { AskTurn } from "./ask-answer";
import { AskOpenersProvider, type AskOpeners } from "./ask-sources";
import { useMeetGate } from "./meet-sheet";

/**
 * `@Frapp` in a channel of the phone's new chat, answered to the asker alone
 * (#4713; 3E9, #7370; R11Phones frame 5). Web's twin is
 * `apps/web/frapp/ask/ask-in-channel.tsx`, which says why it is drawn this
 * way. Today's phone does the same in `components/ask/ask-in-channel.tsx`,
 * which this replaces for the new look.
 *
 * The turn is one of the one Ask conversation (`AskConversationHost`), so
 * the Ask page shows it too; it is never a row of the channel's messages.
 * The channel's screen holds what asking needs here (`useChannelAsk`) and
 * gives it to its timeline and its turns (`ChannelAskProvider`). Which
 * turns are in the channel and where is read from a store a streamed word
 * doesn't change (`@repo/hooks` `ask-channel-turns`), and each turn's row
 * reads its own turn, so an answer being written redraws only its row.
 */
interface ChannelAskValue {
  channelId: string;
  busy: boolean;
  store: AskTurnsStore;
  retry: (id: string, harder?: boolean) => void;
  conversation: Pick<
    ReturnType<typeof useAsk>,
    "setProposal" | "resolveProposal" | "resolveCard" | "dismissFromChannel"
  >;
  /** "Post for everyone here", where the screen stages it. */
  stage: AskPostStage | null;
  /** A source of this turn's didn't open. */
  failedOwner: string | null;
}

const ChannelAskContext = createContext<ChannelAskValue | null>(null);

/** What the channel's screen needs to ask here and draw what was asked. */
export interface ChannelAsk {
  /** Whether this member has Ask, for the composer's `@Frapp` reading. */
  access: AskAccess;
  /** Asking from here; null without Ask. `after` is the newest message's key. */
  send: ((question: string, after: string | null) => void) | null;
  busy: boolean;
  /** The turns, for the screen's post stage. */
  store: AskTurnsStore;
  dismiss: (id: string) => void;
  /** Holds the rest for the timeline and the turns; give it the stage. */
  provide: (stage: AskPostStage | null, children: ReactNode) => ReactNode;
  /** The consent sheet, drawn once by the screen. */
  sheets: ReactNode;
}

/** Asking from one channel's screen (#7370). */
export function useChannelAsk(channelId: string): ChannelAsk {
  const access = useAiSurfaces().askAccess;
  const enabled = access === "yes";
  const {
    exchanges,
    working,
    ask,
    retry,
    setProposal,
    resolveProposal,
    resolveCard,
    dismissFromChannel,
  } = useAsk();
  const { ensureConsent, consentSheet } = useMeetGate();
  const permissions = useMyPermissions().data?.permissions;
  const mayAct = !!permissions && can("ai:act", permissions);
  const [store] = useState(createAskTurnsStore);
  // Before paint, so a question's row is there as its words leave the box.
  useLayoutEffect(() => {
    store.set(enabled ? exchanges : NO_ASK_TURNS);
  }, [store, enabled, exchanges]);
  // The asks the Ask page makes, less its saved line.
  const options = useCallback(
    (): AskOptions => ({ actions: mayAct, gate: ensureConsent }),
    [mayAct, ensureConsent],
  );
  const send = useCallback(
    (question: string, after: string | null) => {
      void ask(question, { ...options(), channelId, afterMessage: after });
    },
    [ask, options, channelId],
  );
  const retryTurn = useCallback(
    (id: string, harder?: boolean) =>
      void retry(id, harder ? { ...options(), effort: "more" } : options()),
    [retry, options],
  );
  const sources = useAskSourceOpener();
  const openSource = sources.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: sources.openingKey,
    }),
    [openSource, sources.openingKey],
  );
  const base = useMemo(
    () => ({
      channelId,
      busy: working,
      store,
      retry: retryTurn,
      conversation: {
        setProposal,
        resolveProposal,
        resolveCard,
        dismissFromChannel,
      },
      failedOwner: sources.failedOwner,
    }),
    [
      channelId,
      working,
      store,
      retryTurn,
      setProposal,
      resolveProposal,
      resolveCard,
      dismissFromChannel,
      sources.failedOwner,
    ],
  );
  const provide = (stage: AskPostStage | null, children: ReactNode) =>
    enabled ? (
      <AskOpenersProvider value={openers}>
        <ChannelAskContext value={{ ...base, stage }}>
          {children}
        </ChannelAskContext>
      </AskOpenersProvider>
    ) : (
      children
    );
  return {
    access,
    send: enabled ? send : null,
    busy: working,
    store,
    dismiss: dismissFromChannel,
    provide,
    sheets: enabled ? consentSheet : null,
  };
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
  rows,
  children,
}: {
  rows: readonly { key: string; at: string }[];
  children: ReactNode;
}) {
  const channel = useContext(ChannelAskContext);
  const places = useChannelAskPlaces(
    channel?.store ?? null,
    channel?.channelId,
  );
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
export function ChannelAskTurn({ id }: { id: string }) {
  const channel = useContext(ChannelAskContext);
  const exchange = useAskTurnIn(channel?.store ?? null, id);
  if (!channel || !exchange) return null;
  return (
    <View testID={`ask-channel-turn-${exchange.id}`} style={styles.frame}>
      <View
        style={styles.head}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${ASK_MENTION_NAME}. ${ASK_COPY.only_you}.`}
      >
        <Symbol name="ask" size="small" tint={color.houseGold} />
        <Text style={styles.name}>{ASK_MENTION_NAME}</Text>
        <Text style={styles.caption}>{ASK_COPY.only_you}</Text>
      </View>
      {/* The member's own words: no message of theirs was posted. */}
      <View style={styles.quote}>
        <Text style={styles.question}>{exchange.question}</Text>
      </View>
      <AskTurn
        quoted
        exchange={exchange}
        cards={channel.conversation}
        busy={channel.busy && exchange.phase !== "working"}
        onRetry={() => channel.retry(exchange.id)}
        onThinkHarder={() => channel.retry(exchange.id, true)}
        onAnswerConsent={() => channel.retry(exchange.id)}
      />
      {channel.failedOwner === exchange.id ? (
        <Text accessibilityLiveRegion="polite" style={styles.caption}>
          {ASK_SOURCE_OPEN_FAILED}
        </Text>
      ) : null}
      {exchange.phase !== "working" ? (
        <TurnActions
          exchange={exchange}
          stage={channel.stage}
          onDismiss={() => channel.conversation.dismissFromChannel(exchange.id)}
        />
      ) : null}
    </View>
  );
}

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
  const offer = askChannelPostOffer(exchange);
  const mine = stage?.turnId === exchange.id;
  const checking = mine && stage.flow.stage === "checking";
  // Waiting in the composer's strip, which has its own ×.
  const waiting = mine && !checking;
  const error = mine && !waiting ? stage.flow.error : null;
  return (
    <View style={styles.actionsWrap}>
      <View style={styles.actions}>
        {offer.kind === "post" && stage ? (
          checking ? (
            <Text accessibilityLiveRegion="polite" style={styles.caption}>
              {ASK_POST_COPY.checking}
            </Text>
          ) : waiting ? null : (
            <Button
              size="base"
              label={ASK_POST_COPY.action}
              onPress={() => stage.stage(exchange.id)}
            />
          )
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
      {offer.kind === "stays" ? (
        <Text style={styles.caption}>{offer.reason}</Text>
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
  name: { ...text("body", "semibold"), color: color.text },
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
