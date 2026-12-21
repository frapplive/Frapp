import {
  useCallback,
  useEffect,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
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
  useAskStatus,
  useAskSuggestions,
  useMyPermissions,
  useMinutesMeetings,
  useViewerDisplayName,
  useViewerUserId,
  type AskExchange,
  type AskOptions,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_HISTORY_COPY,
  ASK_SOURCE_OPEN_FAILED,
  SHELL_WORDS,
  askSavedLine,
  can,
  askSourceOpenTarget,
  formatAiAnswerDate,
  type AskSource,
  type AskSuggestion,
} from "@repo/validation";
import { useAskSourceOpener } from "@/lib/ask/use-ask-source-opener";
import { KeyboardAvoidingArea, ScreenBottomEdge } from "@/lib/keyboard";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";
import { SHELL_PATHS, channelPath, type AskFromKind } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, scrollbar, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { BlurTarget, EdgeBlur, GlassBackdrop, useBlurTarget } from "../ui/glass";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine } from "../ui/states";
import { toast } from "../ui/toast";
import { Wash } from "../ui/wash";
import { Wordmark } from "../ui/wordmark";
import { useAskAccess, useKeptAskDraft } from "./ask-access";
import { AskTurn } from "./ask-answer";
import { AskOpenersProvider, type AskOpeners } from "./ask-sources";
import { AskCardFormsProvider } from "./ask-card";
import { AskField } from "./ask-field";
import { AskGreeting, AskStart } from "./ask-start";
import { useMeetGate } from "./meet-sheet";
import { NewActions } from "./new-actions";
import { askSourcePath } from "./source-path";

/** Where the phone remembers a member has seen the first-open starter. */
const ASK_STARTER_STORE = askStarterStore({
  storage: () => AsyncStorage,
  keyPrefix: ASK_STARTER_KEY_PREFIX.phone,
});

/** Between the safe area and the floating header, and under it (`screen-channel.tsx`). */
const HEADER_ABOVE = space[1.5];
const HEADER_BELOW = space[2];
const EDGE_FADE = space[4];

/**
 * Frapp Intelligence's page on the phone, at `/ask` (3E5, #7366; boards
 * R11Phones frame 1, R15Ask's phone states), pushed over wherever the
 * member was by the plus's ask line or Search's "Ask about…". Web's
 * `frapp/ask/ask-page.tsx` mirrored, part for part, in its words and order:
 *
 * - A member with Frapp Intelligence gets the conversation, titled Frapp
 *   Intelligence: the start view before the first question, then the turns
 *   with the field pinned under them.
 * - A member without it (the chapter has it off, their role may not use it,
 *   a council) gets a page titled New with the greeting and what they can
 *   start, and no field (R15Ask, "A member without it"): nothing says what
 *   is missing.
 * - While that is not yet known, the field's place, so the page never
 *   stands empty under its title.
 *
 * It replaces, for behaviour, today's Ask sheet (`components/ask/`).
 */
export function AskScreen({
  opened = null,
}: {
  /** The record a screen's ⋯ opened Ask with (#7997): its chip. */
  opened?: { kind: AskFromKind; id: string } | null;
} = {}) {
  const access = useAskAccess();
  if (access === "yes") return <AskConversation opened={opened} />;
  return (
    <Screen
      header={
        <Header
          lead="back"
          title={access === "no" ? SHELL_WORDS.new : SHELL_WORDS.ask}
        />
      }
    >
      {access === "no" ? <NewWithoutAssistant /> : <AskLoading />}
    </Screen>
  );
}

function NewWithoutAssistant() {
  const displayName = useViewerDisplayName();
  return (
    <View style={[styles.inset, styles.newWithout]}>
      <AskGreeting displayName={displayName} />
      <NewActions />
    </View>
  );
}

function AskLoading() {
  return (
    <View style={[styles.inset, styles.loading]}>
      <Skeleton label="Loading Frapp Intelligence">
        <View style={styles.loadingField}>
          <SkeletonLine width="full" />
        </View>
      </Skeleton>
    </View>
  );
}

function AskConversation({
  opened,
}: {
  opened: { kind: AskFromKind; id: string } | null;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const target = useBlurTarget();
  const [headerHeight, setHeaderHeight] = useState<number | null>(null);
  const headerTop =
    (headerHeight ?? insets.top + HEADER_ABOVE + size.touch) + HEADER_BELOW;
  const {
    exchanges,
    working,
    ask,
    retry,
    reset,
    setProposal,
    resolveProposal,
    resolveCard,
  } = useAsk();
  const status = useAskStatus();
  const refetchStatus = status.refetch;
  const { ensureConsent, consentSheet } = useMeetGate();
  // A request comes back as a card (`./ask-card`, 3E7), as on web's page.
  // No request for a member without `ai:act`: the server would answer 403.
  // Which actions the chapter has on only words the opening.
  const permissions = useMyPermissions().data?.permissions;
  const mayAct = !!permissions && can("ai:act", permissions);
  const acts = useActStatus({ enabled: mayAct }).data ?? null;
  const canAct = acts !== null && acts.length > 0;
  const { suggestions } = useAskSuggestions({ enabled: true });
  // A card's Edit opens New event or New task over the conversation, which
  // stays mounted under it so the card keeps what was typed.
  const [form, setForm] = useState<ReactNode>(null);
  const forms = useMemo(
    () => ({ open: setForm, close: () => setForm(null) }),
    [],
  );
  const displayName = useViewerDisplayName();
  const opening = useAskStarter({
    userId: useViewerUserId(),
    open: true,
    empty: exchanges.length === 0,
    canAct,
    store: ASK_STARTER_STORE,
  });
  // What is typed survives following a source away and coming back.
  const kept = useKeptAskDraft();
  const [draft, setDraftState] = useState(() => kept.keptDraft());
  const setDraft = (words: string) => {
    setDraftState(words);
    kept.keepDraft(words);
  };
  const field = useRef<TextInput>(null);
  // The box on screen empties with the draft on a send, as the chat
  // composer's does: iOS can put the question back after the clear.
  const { markSent, isStaleEcho } = useClearedOnSend(field, draft, "ask");
  const savedUntil = status.data?.saved_until ?? null;
  const starting = exchanges.length === 0;

  // Whether answers are being saved can change while the app sits open.
  useEffect(() => {
    void refetchStatus({ cancelRefetch: false });
  }, [refetchStatus]);

  // The field takes the focus when the page opens, and follows the field
  // when it moves between the start view and the foot of the thread.
  useEffect(() => {
    field.current?.focus();
  }, [starting]);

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
  const sources = useAskSourceOpener(undefined, openHere);
  const { failedOwner, clearNotice } = sources;
  // A source that didn't open says so, as web's toast does.
  useEffect(() => {
    if (!failedOwner) return;
    toast({ line: ASK_SOURCE_OPEN_FAILED });
    clearNotice();
  }, [failedOwner, clearNotice]);
  const openSource = sources.open;
  const openers = useMemo<AskOpeners>(
    () => ({
      openSource: (owner, source) => void openSource(owner, source),
      openingKey: sources.openingKey,
      openChannel: (channelId) => navigate(channelPath(channelId)),
    }),
    [openSource, sources.openingKey, navigate],
  );

  // What the page was opened from rides on every question until its chip's
  // X takes it off, as web's panel sends the page beside it; the plus adds
  // more (`useAskAttachments`).
  const attach = useAskAttachments(useAskOpenedRecord(opened));
  const attachKinds = useAskAttachKinds();

  const options = (): AskOptions => ({
    // The server keeps nothing from a client that didn't show the line.
    savedNoticeShown: savedUntil !== null,
    // The list of actions only words the opening: a request typed before it
    // arrives, or after it failed to load, must still come back as a card.
    actions: mayAct,
    cardEdits: true,
    // The field's chips: the record this page was opened from, until its
    // X (#7997), and what the plus attached.
    attached: attach.chips,
    // Its photos, once each is up (#8327).
    photos: attach.photos.ready(),
    gate: ensureConsent,
    // Ask's own page keeps its turns in the member's History (#7369).
    save: true,
  });

  function send() {
    if (!draft.trim() || working || attach.photos.unmet) return;
    const words = draft;
    const sending = options();
    setDraft("");
    markSent();
    attach.sent();
    void ask(words, sending);
  }

  function pick(suggestion: AskSuggestion) {
    // A photo still going up would be dropped by the send.
    if (working || attach.photos.unmet) return;
    // A question can name a record someone else wrote, so it is sent as a
    // suggestion; the one request holds none and goes like typed words.
    const sending = { ...options(), suggested: !suggestion.request };
    attach.sent();
    void ask(suggestion.text, sending);
  }

  // Taken apart here: lint reads the whole object as a ref once one part of
  // it is handed to `ref`.
  const {
    view: threadView,
    contentSized,
    viewLaidOut,
    threadLaidOut,
    newestLaidOut,
    unpin,
    scrolled,
  } = useFollowNewest(exchanges);

  const fieldBlock = (
    <View style={styles.fieldBlock}>
      {savedUntil ? (
        <Text style={styles.saved}>
          {askSavedLine(formatAiAnswerDate(savedUntil))}
        </Text>
      ) : null}
      <AskField
        field={field}
        value={draft}
        onChange={(next) => {
          if (isStaleEcho(next)) return;
          setDraft(next);
        }}
        onSend={send}
        // Only a question still being answered holds Send. An allowance
        // used is the server's to say each time, so Send never waits on a
        // stale one after it is back (R15Ask greys it; see web's page).
        unmet={working ? ASK_COPY.still_answering_word : null}
        tall={false}
        attach={attach}
        attachKinds={attachKinds}
      />
    </View>
  );

  return (
    <AskOpenersProvider value={openers}>
      <AskCardFormsProvider value={forms}>
        {form ? <View style={styles.screen}>{form}</View> : null}
        <GlassBackdrop value={target.backdrop}>
          <View style={[styles.screen, form ? styles.hidden : null]}>
            <EdgeBlur height={headerTop - HEADER_BELOW} fade={EDGE_FADE} />
            <View
              pointerEvents="box-none"
              style={[styles.head, { paddingTop: insets.top + HEADER_ABOVE }]}
              onLayout={(event: LayoutChangeEvent) =>
                setHeaderHeight(Math.ceil(event.nativeEvent.layout.height))
              }
              testID="ask-header"
            >
              <Header
                floating
                lead="back"
                title={ASK_COPY.name}
                titleNode={<Wordmark role="body" />}
                floatingActions={
                  <>
                    {/* Both buttons always sit in the right glass pill (#8548),
                        even before the first question. */}
                    <IconButton
                      symbol="history"
                      label={ASK_HISTORY_COPY.title}
                      surface="inGlass"
                      onPress={() => router.push(SHELL_PATHS.askHistory)}
                    />
                    <IconButton
                      symbol="compose"
                      label={ASK_COPY.new_thread}
                      surface="inGlass"
                      onPress={() => {
                        reset();
                        field.current?.focus();
                      }}
                    />
                  </>
                }
              />
            </View>
            <BlurTarget
              blurs={target.blurs}
              onTarget={target.onTarget}
              style={styles.fill}
            >
              <Wash />
              <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
                <ScrollView
                  ref={threadView}
                  style={styles.fill}
                  contentContainerStyle={[
                    styles.thread,
                    { paddingTop: headerTop },
                  ]}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  indicatorStyle={scrollbar.indicatorOnPhone}
                  onLayout={viewLaidOut}
                  onContentSizeChange={contentSized}
                  onScroll={scrolled}
                  onScrollBeginDrag={unpin}
                  scrollEventThrottle={16}
                >
                  {starting ? (
                    <AskStart
                      displayName={displayName}
                      mode={opening.mode}
                      onStarterShown={opening.starterShown}
                      canAct={canAct}
                      suggestions={suggestions}
                      onPick={pick}
                    />
                  ) : (
                    <View style={styles.turns} onLayout={threadLaidOut}>
                      {exchanges.map((exchange, index) => {
                        const newest = index === exchanges.length - 1;
                        return (
                          <NewestHolder
                            key={exchange.id}
                            onLayout={newest ? newestLaidOut : undefined}
                          >
                            <AskTurn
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
                          </NewestHolder>
                        );
                      })}
                    </View>
                  )}
                </ScrollView>
                {/* The field sits at the foot of the screen from the start,
                    clear of the home bar or a gap over the keyboard (#8028, #8548). */}
                <ScreenBottomEdge gap={space[3]} style={styles.foot}>
                  {fieldBlock}
                </ScreenBottomEdge>
              </KeyboardAvoidingArea>
            </BlurTarget>
            {consentSheet}
          </View>
        </GlassBackdrop>
      </AskCardFormsProvider>
    </AskOpenersProvider>
  );
}

function NewestHolder({
  onLayout,
  children,
}: {
  onLayout?: (event: LayoutChangeEvent) => void;
  children: ReactNode;
}) {
  return <View onLayout={onLayout}>{children}</View>;
}

/**
 * Where the thread's view sits, as web's page does it (`useFollowNewest`
 * in `frapp/ask/ask-page.tsx`): a new question is scrolled to only as far
 * as the thread's words reach, so while there is room below nothing above
 * it moves (Paul, 2026-12-15), and while the member hasn't scrolled up the
 * view follows the newest words as they grow. The member's own drag lets
 * go, so the line being read never moves; a new question takes hold again.
 */
function useFollowNewest(exchanges: readonly AskExchange[]) {
  const view = useRef<ScrollView>(null);
  const pinned = useRef(true);
  const viewHeight = useRef(0);
  const threadTop = useRef(0);
  const newest = useRef({ top: 0, height: 0 });
  const offset = useRef(0);
  const contentHeight = useRef(0);

  // The newest turn's top, or its last line at the bottom when it is taller
  // than the view.
  const settle = useCallback(() => {
    if (!pinned.current || viewHeight.current === 0) return;
    const top = threadTop.current + newest.current.top;
    const wanted = Math.max(
      top,
      top + newest.current.height - viewHeight.current,
    );
    // Never past the end of the words: a thread that still fits stays put.
    const to = Math.min(
      wanted,
      Math.max(contentHeight.current - viewHeight.current, 0),
    );
    if (Math.abs(offset.current - to) > 1) {
      view.current?.scrollTo({ y: to, animated: false });
      offset.current = to;
    }
  }, []);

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

  // A new question takes hold again and goes to the top of the view.
  const lastId = exchanges.at(-1)?.id ?? null;
  useEffect(() => {
    if (lastId === null) return;
    pinned.current = true;
    settle();
  }, [lastId, settle]);

  const unpin = useCallback(() => {
    pinned.current = false;
  }, []);
  const scrolled = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    [],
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
    unpin,
    scrolled,
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  hidden: { display: "none" },
  fill: { flex: 1 },
  head: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  inset: { paddingHorizontal: size.screenInset },
  newWithout: { gap: space[5], paddingBottom: space[6] },
  loading: { paddingTop: space[12], paddingBottom: space[6] },
  loadingField: { height: size.composer, justifyContent: "center" },
  thread: {
    flexGrow: 1,
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
    paddingBottom: space[4],
  },
  turns: { gap: space[8] },
  fieldBlock: { gap: space[2] },
  // The chip sits at the field's start, never stretched across it.
  saved: { ...text("meta"), color: color.textMuted },
  foot: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
});
