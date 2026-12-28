import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type TextInput,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ASK_STARTER_KEY_PREFIX,
  askStarterStore,
  useActStatus,
  useAsk,
  useAskAttachKinds,
  useAskAttachments,
  useAskOpenedRecord,
  useAskStarter,
  useAskSuggestions,
  useAskThreads,
  useMyPermissions,
  useMinutesMeetings,
  useViewerDisplayName,
  useViewerUserId,
  type AskOptions,
  type AskThreadView,
} from "@repo/hooks";
import {
  ASK_COPY,
  askStillThinking,
  ASK_THREADS_COPY,
  SIDE_PANE_WORDS,
  can,
  askSourceOpenTarget,
  OFFLINE_WORD,
  type AskSource,
  type AskSuggestion,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";
import {
  ConversationFrame,
  ConversationStage,
  InRoom,
  useConversationRoom,
  type ConversationRoom,
} from "../chat/screen-channel";
import {
  ASK_THREAD_PARAM,
  TABS,
  askThreadsPath,
  channelPath,
} from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { Crest } from "@repo/ui/phone/crest";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";
import { TopName } from "@repo/ui/phone/top-name";
import { useMayAsk } from "./ask-access";
import { AskTurn } from "./ask-answer";
import {
  AskOpenersProvider,
  type AskOpeners,
  sayCantOpenSource,
} from "./ask-sources";
import { AskCardForms } from "./ask-card-forms";
import { AskField } from "./ask-field";
import { AskLight } from "./ask-light";
import { AskStart } from "./ask-start";
import { useMeetGate } from "./meet-sheet";
import { askSourcePath } from "./source-path";
import { FrappIntelligenceMark } from "./wordmark";

/** Where the phone remembers a member has seen the first-open starter. */
const ASK_STARTER_STORE = askStarterStore({
  storage: () => AsyncStorage,
  keyPrefix: ASK_STARTER_KEY_PREFIX.phone,
});

/** Goes to the start of a new thread, on this screen. */
function useNewThread(): () => void {
  const router = useRouter();
  const { startThread } = useAskThreads();
  return useCallback(
    () => router.setParams({ [ASK_THREAD_PARAM]: startThread() }),
    [router, startThread],
  );
}

/**
 * Frapp Intelligence on the phone, at `/ask?thread=<key>` (3E5, #7366;
 * #8548), pushed over wherever the member was: one thread, its question
 * field at the foot and its name under the wordmark once it has one. Web
 * shows the same thread in its panel.
 *
 * A link that names no thread gets a new one. Someone without Frapp
 * Intelligence is on Chat instead (`spec/ui/mobile/navigation.md`), and while
 * that isn't known yet the screen holds the field's place.
 */
export function AskScreen({ threadKey }: { threadKey: string | null }) {
  const access = useMayAsk();
  const router = useRouter();
  const newThread = useNewThread();
  // Only in front: `setParams` names whichever screen is.
  useFocusEffect(
    useCallback(() => {
      if (access === "no") router.dismissTo(TABS.chat.path);
      else if (access === "yes" && !threadKey) newThread();
    }, [access, threadKey, router, newThread]),
  );
  if (access !== "yes" || !threadKey) {
    return (
      <ConversationFrame
        behind={<AskLight strength="start" />}
        header={
          <TopName
            name={ASK_COPY.name}
            mark={<FrappIntelligenceMark size="body" />}
            entries={[]}
          />
        }
      >
        <AskLoading />
      </ConversationFrame>
    );
  }
  return <AskThread key={threadKey} threadKey={threadKey} />;
}

function AskLoading() {
  return (
    <InRoom style={styles.waiting}>
      <Skeleton label="Loading Frapp Intelligence">
        <View style={styles.loadingField}>
          <SkeletonLine width="full" />
        </View>
      </Skeleton>
    </InRoom>
  );
}

function AskThread({ threadKey }: { threadKey: string }) {
  const router = useRouter();
  const newThread = useNewThread();
  const thread = useAsk(threadKey);
  const { exchanges, working, ask, retry, title, reading } = thread;
  const { setProposal, resolveProposal, resolveCard } = thread;
  const { ensureConsent, consentSheet } = useMeetGate();
  // A request comes back as a card (`./ask-card`, 3E7), as on web's page.
  // No request for a member without `ai:act`: the server would answer 403.
  // Which actions the chapter has on only words the opening.
  const permissions = useMyPermissions().data?.permissions;
  const mayAct = !!permissions && can("ai:act", permissions);
  const acts = useActStatus({ enabled: mayAct }).data ?? null;
  const canAct = acts !== null && acts.length > 0;
  const { suggestions } = useAskSuggestions({ enabled: true });
  const displayName = useViewerDisplayName();
  const opening = useAskStarter({
    userId: useViewerUserId(),
    open: true,
    empty: exchanges.length === 0,
    canAct,
    store: ASK_STARTER_STORE,
  });
  // What is typed stays with its thread: it is there again after following
  // a source away, or going to another thread and back.
  const [draft, setDraftState] = useState(thread.draft);
  const setDraft = (words: string) => {
    setDraftState(words);
    thread.keepDraft(words);
  };
  const field = useRef<TextInput>(null);
  // The box on screen empties with the draft on a send, as the chat
  // composer's does: iOS can put the question back after the clear.
  const { markSent, isStaleEcho } = useClearedOnSend(field, draft, "ask");
  const blank = title === null;

  // A source the new tree has a screen for opens it by the shell's own
  // navigation, so a tab (Calendar) is gone down to, never pushed over Ask.
  const navigate = useShellNav();
  // Minutes open on their meeting's screen (3B12, #7290), found in the
  // minutes list, read once an answer has cited some.
  const citesMinutes = exchanges.some((exchange) =>
    exchange.answer?.sources.some(
      (source) => askSourceOpenTarget(source)?.type === "meeting",
    ),
  );
  const minutes = useMinutesMeetings({ enabled: citesMinutes }).byId;
  const openHere = useCallback(
    (source: AskSource) => {
      const path = askSourcePath(source, minutes);
      if (!path) return false;
      navigate(path);
      return true;
    },
    [navigate, minutes],
  );
  const sources = useAskSourceOpener(sayCantOpenSource, undefined, openHere);
  const openSource = sources.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: sources.openingKey,
      openChannel: (channelId) => navigate(channelPath(channelId)),
    }),
    [openSource, sources.openingKey, navigate],
  );

  // The record the thread was started from rides on every question until
  // its chip's X takes it off, as web's panel sends the page beside it; the
  // plus adds more (`useAskAttachments`).
  const attach = useAskAttachments(
    useAskOpenedRecord(thread.from),
    thread.field,
  );
  const attachKinds = useAskAttachKinds();

  const options = (): AskOptions => ({
    // The list of actions only words the opening: a request typed before it
    // arrives, or after it failed to load, must still come back as a card.
    actions: mayAct,
    cardEdits: true,
    // The field's chips: the record the thread was started from, until its
    // X (#7997), and what the plus attached.
    attached: attach.chips,
    // Its photos, once each is up (#8327).
    photos: attach.photos.ready(),
    gate: ensureConsent,
    // Its turns are kept in the member's threads (#7369).
    save: true,
  });

  // Only a thread that is all here takes a question; one that is answering
  // offers Stop in Send's place.
  // An allowance used is the server's to say each time, so Send never waits
  // on a stale one after it is back (R15Ask greys it; see web's page).
  const { isOffline } = useConnection();
  const unmet =
    reading === "loading"
      ? SIDE_PANE_WORDS.threadLoading
      : isOffline
        ? OFFLINE_WORD
        : null;

  function send() {
    if (!draft.trim() || working || unmet || attach.photos.unmet) return;
    const words = draft;
    const sending = options();
    setDraft("");
    markSent();
    attach.sent();
    void ask(words, sending);
  }

  function pick(suggestion: AskSuggestion) {
    // A photo still going up would be dropped by the send.
    // Offline it is still asked, and says it failed.
    if (working || reading === "loading" || attach.photos.unmet) return;
    // A question can name a record someone else wrote, so it is sent as a
    // suggestion; the one request holds none and goes like typed words.
    const sending = { ...options(), suggested: !suggestion.request };
    attach.sent();
    void ask(suggestion.text, sending);
  }

  // A question asked in the bar (#9140) is asked here as this opens. Only a
  // new thread opens to be typed in: one with an answer in it opens to be
  // read, with no keyboard over it.
  const opened = useEffectEvent(() => {
    const first = thread.takeQuestion();
    if (first)
      void ask(first.words, { ...options(), suggested: first.suggested });
    else if (blank) field.current?.focus();
  });
  useEffect(() => opened(), []);

  const foot = (
    <AskField
      field={field}
      value={draft}
      onChange={(next) => {
        if (isStaleEcho(next)) return;
        setDraft(next);
      }}
      onSend={send}
      onStop={working ? thread.stop : null}
      unmet={unmet}
      attach={attach}
      attachKinds={attachKinds}
    />
  );

  return (
    <AskOpenersProvider value={openers}>
      <AskCardForms>
        <ConversationFrame
          behind={
            <AskLight
              strength={
                working ? "thinking" : exchanges.length > 0 ? "rest" : "start"
              }
            />
          }
          header={
            <TopName
              name={ASK_COPY.name}
              mark={<FrappIntelligenceMark size="body" />}
              line={title === null ? null : { words: title }}
              entries={[
                // A blank thread is already a new one.
                ...(blank
                  ? []
                  : [
                      {
                        label: ASK_COPY.new_thread,
                        track: "New thread",
                        icon: "compose" as const,
                        onSelect: newThread,
                      },
                    ]),
                {
                  label: ASK_THREADS_COPY.title,
                  track: "All threads",
                  icon: "history",
                  onSelect: () => router.push(askThreadsPath(threadKey)),
                },
              ]}
            />
          }
        >
          <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
            {reading === "gone" || reading === "failed" ? (
              // Nothing can be asked in it, so there is no field.
              <InRoom>
                {reading === "gone" ? (
                  <EmptyLine line={ASK_THREADS_COPY.gone} />
                ) : (
                  <ErrorCard
                    title={ASK_THREADS_COPY.openFailed}
                    retryLabel={ASK_THREADS_COPY.tryAgain}
                    onRetry={thread.readAgain}
                  />
                )}
              </InRoom>
            ) : (
              <ConversationStage foot={foot}>
                {reading === "loading" ? (
                  <ThreadLoading />
                ) : (
                  <ThreadScroll thread={thread}>
                    {exchanges.length === 0 ? (
                      <AskStart
                        displayName={displayName}
                        mode={opening.mode}
                        onStarterShown={opening.starterShown}
                        canAct={canAct}
                        suggestions={suggestions}
                        onPick={pick}
                      />
                    ) : (
                      exchanges.map((exchange) => (
                        <AskTurn
                          key={exchange.id}
                          exchange={exchange}
                          cards={{
                            setProposal,
                            resolveProposal,
                            resolveCard,
                          }}
                          busy={working && exchange.phase !== "working"}
                          onRetry={() => void retry(exchange.id, options())}
                          onThinkHarder={() =>
                            void retry(exchange.id, {
                              ...options(),
                              effort: "more",
                            })
                          }
                          onAnswerConsent={() =>
                            void retry(exchange.id, options())
                          }
                        />
                      ))
                    )}
                  </ThreadScroll>
                )}
              </ConversationStage>
            )}
          </KeyboardAvoidingArea>
        </ConversationFrame>
        {consentSheet}
      </AskCardForms>
    </AskOpenersProvider>
  );
}

/** A thread being read back: a question, then its answer's lines. */
function ThreadLoading() {
  return (
    <InRoom style={styles.waiting}>
      <Skeleton label={SIDE_PANE_WORDS.threadLoading}>
        <View style={styles.loadingLines}>
          <SkeletonLine width="medium" />
          <SkeletonLine width="full" />
          <SkeletonLine width="long" />
        </View>
      </Skeleton>
    </InRoom>
  );
}

/**
 * A thread's turns, or what a blank one opens with, scrolling under the
 * header and the field (`ConversationStage`).
 */
function ThreadScroll({
  thread,
  children,
}: {
  thread: AskThreadView;
  children: ReactNode;
}) {
  const room = useConversationRoom();
  const {
    view,
    contentSized,
    viewLaidOut,
    threadLaidOut,
    newestLaidOut,
    letGo,
    scrolled,
  } = useFollowNewest(thread, room);
  const turns = Children.toArray(children);
  const blank = thread.exchanges.length === 0;
  return (
    <ScrollView
      ref={view}
      style={styles.fill}
      contentContainerStyle={[
        styles.thread,
        { paddingTop: room.top + space[2], paddingBottom: room.bottom },
      ]}
      scrollIndicatorInsets={{ top: room.top, bottom: room.bottom }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      indicatorStyle={scrollbar.indicatorOnPhone}
      onLayout={viewLaidOut}
      onContentSizeChange={contentSized}
      onScroll={scrolled}
      onScrollBeginDrag={letGo}
      scrollEventThrottle={16}
    >
      <View
        style={blank ? styles.fills : styles.turns}
        onLayout={threadLaidOut}
      >
        {turns.map((turn, index) => (
          <View
            key={isValidElement(turn) && turn.key ? turn.key : index}
            style={blank && styles.fills}
            onLayout={index === turns.length - 1 ? newestLaidOut : undefined}
          >
            {turn}
          </View>
        ))}
      </View>
      {/* Under the newest answer, never over the field (#7739). */}
      {blank || askStillThinking(thread.exchanges.at(-1)) ? null : (
        <View style={styles.end}>
          <Crest size="end" />
          <Text style={styles.disclaimer}>{ASK_COPY.disclaimer}</Text>
        </View>
      )}
    </ScrollView>
  );
}

/** Within this of the end, the member is reading the newest words. */
const AT_END_WITHIN = space[6];

/**
 * Where the thread's view sits, as web's pane does it: a new question is
 * scrolled to only as far as the thread's words reach, so while there is
 * room below nothing above it moves (Paul, 2026-12-15), and while the member
 * hasn't scrolled up the view follows the newest words as they grow. The
 * member's own drag lets go, so the line being read never moves; a new
 * question takes hold again.
 *
 * Each thread keeps the place it was left at. One left partway up opens
 * there again, not at its end.
 *
 * `room` is what the header and the field cover of the view: the part
 * between them is what the member sees.
 */
function useFollowNewest(thread: AskThreadView, room: ConversationRoom) {
  const { exchanges, place, keepPlace } = thread;
  const view = useRef<ScrollView>(null);
  const [left] = useState(place);
  const partway = left !== null && !left.atEnd;
  // The place to go back to, until its words are drawn.
  const leftAt = useRef(partway ? left.top : null);
  const pinned = useRef(!partway);
  const viewHeight = useRef(0);
  const threadTop = useRef(0);
  const newest = useRef({ top: 0, height: 0 });
  const offset = useRef(0);
  const contentHeight = useRef(0);

  // The newest turn's top, or its last line at the bottom when it is taller
  // than what shows.
  const settle = useCallback(() => {
    if (viewHeight.current === 0 || contentHeight.current === 0) return;
    // Never past the end of the words: a thread that still fits stays put.
    const end = Math.max(contentHeight.current - viewHeight.current, 0);
    let to: number;
    if (leftAt.current !== null) {
      to = Math.min(leftAt.current, end);
      if (end >= leftAt.current) leftAt.current = null;
    } else if (pinned.current) {
      const top = threadTop.current + newest.current.top - room.top;
      const shows = viewHeight.current - room.top - room.bottom;
      to = Math.min(Math.max(top, top + newest.current.height - shows), end);
    } else {
      return;
    }
    if (Math.abs(offset.current - to) > 1) {
      view.current?.scrollTo({ y: to, animated: false });
      offset.current = to;
    }
  }, [room.top, room.bottom]);
  // The field grew or the header did: the same words stay in view.
  useEffect(settle, [settle]);

  const viewLaidOut = useCallback(
    (event: LayoutChangeEvent) => {
      viewHeight.current = event.nativeEvent.layout.height;
      settle();
    },
    [settle],
  );
  const threadLaidOut = useCallback(
    (event: LayoutChangeEvent) => {
      threadTop.current = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );
  const newestLaidOut = useCallback(
    (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      newest.current = { top: y, height };
      settle();
    },
    [settle],
  );

  // A new question takes hold again and goes to the top of the view. The
  // turns a thread opens with are not new.
  const lastId = exchanges.at(-1)?.id ?? null;
  const drawnId = useRef(lastId);
  useEffect(() => {
    if (lastId === null || lastId === drawnId.current) return;
    drawnId.current = lastId;
    leftAt.current = null;
    pinned.current = true;
    settle();
  }, [lastId, settle]);

  const letGo = useCallback(() => {
    leftAt.current = null;
    pinned.current = false;
  }, []);
  const scrolled = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      const top = event.nativeEvent.contentOffset.y;
      offset.current = top;
      if (lastId === null || leftAt.current !== null) return;
      const below = contentHeight.current - viewHeight.current - top;
      keepPlace({ top, atEnd: below <= AT_END_WITHIN });
    },
    [lastId, keepPlace],
  );

  const contentSized = useCallback(
    (_width: number, height: number) => {
      contentHeight.current = height;
      settle();
    },
    [settle],
  );

  return {
    view,
    contentSized,
    viewLaidOut,
    threadLaidOut,
    newestLaidOut,
    letGo,
    scrolled,
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  waiting: { paddingHorizontal: size.screenInset },
  end: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingTop: space[5],
  },
  disclaimer: { flex: 1, ...text("meta"), color: color.textMuted },
  loadingField: { height: size.composer, justifyContent: "center" },
  loadingLines: { gap: space[3], paddingTop: space[3] },
  thread: { flexGrow: 1, paddingHorizontal: size.screenInset },
  turns: { gap: space[8] },
  fills: { flexGrow: 1 },
});
