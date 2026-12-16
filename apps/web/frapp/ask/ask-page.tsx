"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ASK_STARTER_KEY_PREFIX,
  askStarterStore,
  useActStatus,
  useAsk,
  useAskStarter,
  useAskStatus,
  useAskSuggestions,
  useMyPermissions,
  useViewerDisplayName,
  useViewerUserId,
  type AskExchange,
  type AskOptions,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_HISTORY_COPY,
  SHELL_WORDS,
  askSavedLine,
  can,
  formatAiAnswerDate,
  type AskFrom,
  type AskSuggestion,
} from "@repo/validation";
import { CHAT_PATH, PAGE_PATHS, shellPage } from "../shell/pages";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { growField } from "../ui/grow-field";
import { IconButton } from "../ui/icon-button";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { AskTurn } from "./ask-answer";
import { AskHistoryPane } from "./ask-history";
import { AskField } from "./ask-field";
import { useAskHost } from "./ask-host";
import { AskGreeting, AskStart } from "./ask-start";
import { useMeetGate } from "./meet-dialog";
import { NewActions } from "./new-actions";

/** Where this browser remembers a member has seen the first-open starter. */
const ASK_STARTER_STORE = askStarterStore({
  storage: () => window.localStorage,
  keyPrefix: ASK_STARTER_KEY_PREFIX.web,
});

/** Where `child` starts inside the scrolling `view`, in its scroll space. */
function offsetIn(view: HTMLElement, child: HTMLElement): number {
  return (
    child.getBoundingClientRect().top -
    view.getBoundingClientRect().top +
    view.scrollTop
  );
}

/**
 * New's page in the new app, at `/ask` (3E4, #7365; boards R10New, R11Start,
 * R11Answer, R15Ask). The sidebar's New opens it.
 *
 * - A member with Frapp Intelligence gets the conversation, titled Frapp
 *   Intelligence: the start view before the first question, then one
 *   centred column of turns with the field pinned under it.
 * - A member without it (the chapter has it off, their role may not use it,
 *   a council, an officer viewing as a role) gets a page titled New with
 *   the greeting and what they can start, and no field (R15Ask, "A member
 *   without it"): nothing says what is missing.
 * - While that is not yet known, the field's place, so the page never
 *   stands empty under its title.
 */
export function AskPage() {
  const router = useRouter();
  const host = useAskHost();
  const access = host?.access ?? "unknown";
  const page = shellPage(PAGE_PATHS.ask);
  const close = page.closes ? () => router.push(CHAT_PATH) : undefined;
  if (access === "yes") return <AskConversationPane onClose={close} />;
  return (
    <Pane>
      <PaneHeader
        title={access === "no" ? SHELL_WORDS.new : page.title}
        onClose={close}
      />
      {access === "no" ? <NewWithoutAssistant /> : <AskLoading />}
    </Pane>
  );
}

/** The column every part of the page keeps to (R11Start, R11Answer). */
const COLUMN_CLASS = "fr:mx-auto fr:w-full fr:max-w-ask-column";

function NewWithoutAssistant() {
  const displayName = useViewerDisplayName();
  return (
    <div
      data-scroll-gutter
      className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:px-pane-pad fr:pb-6"
    >
      <div className={cn(COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-5")}>
        <AskGreeting displayName={displayName} />
        <NewActions />
      </div>
    </div>
  );
}

function AskLoading() {
  return (
    <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:justify-end fr:px-pane-pad fr:pb-6">
      <Skeleton label="Loading Frapp Intelligence" className={COLUMN_CLASS}>
        <SkeletonLine
          width="full"
          className="fr:h-composer fr:rounded-composer"
        />
      </Skeleton>
    </div>
  );
}

/** The page open beside the panel, as its chip names it and the server reads it. */
export interface AskPageFrom {
  /** Which record: a new one brings the chip back after its X. */
  key: string;
  from: AskFrom;
  /** The record's name, once read. */
  label: string;
  kind: "event" | "task" | "channel";
}

/** The conversation docked beside a page (`./ask-panel.tsx`). */
export interface AskPanelProps {
  /** The record the page beside has open, for the field's chip. */
  from: AskPageFrom | null;
  /** Opens the same thread as `/ask`. */
  onFullPage: () => void;
  /** In a window too narrow for both: back to the page, in place of close. */
  back: { to: string; onBack: () => void } | null;
}

const FROM_SYMBOL = {
  event: S.calendar,
  task: S.task,
  channel: S.channel,
} as const;

export function AskConversationPane({
  onClose,
  panel,
}: {
  onClose?: () => void;
  /** Set when the conversation is docked beside a page, not its own page. */
  panel?: AskPanelProps;
}) {
  const host = useAskHost();
  const {
    exchanges,
    working,
    ask,
    retry,
    reset,
    setProposal,
    resolveProposal,
    resolveCard,
    conversationId,
    open,
  } = useAsk();
  // History is its own view on this page (R11History), not a route: the
  // conversation and the draft stay as they were behind it.
  const [view, setView] = useState<"chat" | "history">("chat");
  const status = useAskStatus();
  const refetchStatus = status.refetch;
  const { ensureConsent, consentDialog } = useMeetGate();
  // A request comes back as a card (`./ask-card`, 3E6). No request for a
  // member without `ai:act`: the server would answer 403. Which actions the
  // chapter has on only words the opening.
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
  // What is typed survives following a source away and coming back.
  const [draft, setDraftState] = useState(() => host?.keptDraft() ?? "");
  const setDraft = (text: string) => {
    setDraftState(text);
    host?.keepDraft(text);
  };
  const field = useRef<HTMLTextAreaElement>(null);
  // Words handed over while the page is already open (Find, #7427) go into
  // the field too; a hand-off from before it opened is already in `draft`.
  const handed = host?.handed ?? null;
  const seenHandOff = useRef(handed?.count ?? 0);
  useEffect(() => {
    if (!handed || handed.count === seenHandOff.current) return;
    seenHandOff.current = handed.count;
    setDraftState(handed.text);
    setView("chat");
  }, [handed]);
  const savedUntil = status.data?.saved_until ?? null;
  const starting = exchanges.length === 0;
  // The page beside the panel rides along with each question until its X
  // takes it off; another page's record brings a chip back.
  const [dropped, setDropped] = useState<string | null>(null);
  // Opening another record clears the X, so coming back to the first one
  // brings its chip back (state from the previous render, as React's
  // "storing information from previous renders" does).
  const fromKey = panel?.from?.key ?? null;
  const [seenKey, setSeenKey] = useState(fromKey);
  if (fromKey !== seenKey) {
    setSeenKey(fromKey);
    if (fromKey !== null && fromKey !== dropped) setDropped(null);
  }
  const chip = panel?.from && panel.from.key !== dropped ? panel.from : null;
  // Beside the page it is a side pane; over it, in a window too narrow for
  // both, it takes the page's room as any pane with a back arrow does.
  const paneWidth = panel && !panel.back ? "side" : "fill";
  const ChipSymbol = chip ? FROM_SYMBOL[chip.kind] : null;

  // Whether answers are being saved can change while the app sits open.
  useEffect(() => {
    void refetchStatus({ cancelRefetch: false });
  }, [refetchStatus]);

  // The field takes the focus when the page opens, follows the field when
  // it moves between the start view and the foot of the thread, and comes
  // back to it from History.
  useEffect(() => {
    if (view === "chat") field.current?.focus({ preventScroll: true });
  }, [starting, view]);

  // The field grows with what is typed.
  useLayoutEffect(() => {
    growField(field.current);
  }, [draft, starting]);

  const options = (): AskOptions => ({
    // The server keeps nothing from a client that didn't show the line.
    savedNoticeShown: savedUntil !== null,
    // The list of actions only words the opening: a request typed before it
    // arrives, or after it failed to load, must still come back as a card.
    actions: mayAct,
    cardEdits: true,
    ...(chip ? { from: chip.from } : {}),
    gate: ensureConsent,
    // Ask's own page keeps its conversation in History (#7369).
    save: true,
  });

  function send() {
    if (!draft.trim() || working) return;
    const text = draft;
    setDraft("");
    void ask(text, options());
  }

  function pick(suggestion: AskSuggestion) {
    if (working) return;
    // A question can name a record someone else wrote, so it is sent as a
    // suggestion; the one request holds none and goes like typed words.
    void ask(suggestion.text, { ...options(), suggested: !suggestion.request });
  }

  const { attachView, attachThread, attachNewest, unpin, scrolled } =
    useFollowNewest(exchanges);

  const startNew = () => {
    reset();
    setView("chat");
    field.current?.focus({ preventScroll: true });
  };

  if (view === "history") {
    return (
      <>
        <AskHistoryPane
          currentId={conversationId}
          onBack={() => setView("chat")}
          onNew={startNew}
          onOpen={(chat) => {
            open(chat);
            setView("chat");
          }}
          onCurrentDeleted={reset}
          onClose={onClose}
          width={paneWidth}
          compact={!!panel}
        />
        {consentDialog}
      </>
    );
  }

  const fieldBlock = (
    <div className={cn(COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-2")}>
      {savedUntil ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {askSavedLine(formatAiAnswerDate(savedUntil))}
        </p>
      ) : null}
      {chip && ChipSymbol ? (
        <div className="fr:flex fr:min-w-0">
          <Chip
            lead={
              <ChipSymbol aria-hidden="true" className="fr:size-icon-small" />
            }
            onRemove={() => setDropped(chip.key)}
            removeLabel={ASK_COPY.remove_from(chip.label)}
            className="fr:max-w-full fr:min-w-0"
          >
            <span className="fr:truncate">{chip.label}</span>
          </Chip>
        </div>
      ) : null}
      <AskField
        field={field}
        value={draft}
        onChange={setDraft}
        onSend={send}
        // Only a question still being answered holds Send. An allowance
        // used is the server's to say each time, so Send never waits on a
        // stale one after it is back (R15Ask greys it; see the PR).
        unmet={working ? ASK_COPY.still_answering_word : null}
        tall={starting}
      />
    </div>
  );

  return (
    <Pane width={paneWidth}>
      <PaneHeader
        // The panel's header is a side pane's, so the name keeps its letters.
        compact={!!panel}
        title={ASK_COPY.name}
        {...(panel?.back ? { back: panel.back } : {})}
        action={
          <>
            <IconButton
              label={ASK_HISTORY_COPY.title}
              onClick={() => setView("history")}
            >
              <S.history aria-hidden="true" />
            </IconButton>
            {/* Nothing to start over from before the first question (R11Start). */}
            {starting ? null : (
              <IconButton label={ASK_COPY.new_conversation} onClick={startNew}>
                <S.compose aria-hidden="true" />
              </IconButton>
            )}
            {panel ? (
              <IconButton label={ASK_COPY.full_page} onClick={panel.onFullPage}>
                <S.expandPane aria-hidden="true" />
              </IconButton>
            ) : null}
          </>
        }
        onClose={onClose}
      />
      <div
        ref={attachView}
        onScroll={scrolled}
        onWheel={(event) => {
          if (event.deltaY < 0) unpin();
        }}
        onTouchMove={unpin}
        data-ask-thread-view=""
        data-scroll-gutter
        className={cn(
          "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:pb-4",
          paneEdgeClass(paneWidth),
        )}
      >
        {starting ? (
          <div className={COLUMN_CLASS}>
            <AskStart
              displayName={displayName}
              mode={opening.mode}
              onStarterShown={opening.starterShown}
              canAct={canAct}
              suggestions={suggestions}
              onPick={pick}
            >
              {fieldBlock}
              <NewActions />
            </AskStart>
          </div>
        ) : (
          <div
            ref={attachThread}
            className={cn(COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-8 fr:pt-2")}
          >
            {exchanges.map((exchange, index) => {
              const newest = index === exchanges.length - 1;
              return (
                <div
                  key={exchange.id}
                  data-ask-turn={exchange.id}
                  ref={newest ? attachNewest : undefined}
                >
                  <AskTurn
                    exchange={exchange}
                    cards={{ setProposal, resolveProposal, resolveCard }}
                    busy={working && exchange.phase !== "working"}
                    onRetry={() => void retry(exchange.id, options())}
                    onThinkHarder={() =>
                      void retry(exchange.id, { ...options(), effort: "more" })
                    }
                    onAnswerConsent={() => void retry(exchange.id, options())}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {starting ? null : (
        <div className={cn("fr:shrink-0 fr:pt-2 fr:pb-5", paneEdgeClass(paneWidth))}>
          {fieldBlock}
        </div>
      )}
      {consentDialog}
    </Pane>
  );
}

/**
 * Where the thread's view sits: a new question is scrolled to only as far
 * as the thread's own words reach, so while there is room below, nothing
 * above it moves (Paul, 2026-12-15: "sending a new message ... should not
 * push everything above it up if there is still space below"). No blank
 * room is added under the newest turn to lift its question to the top, as
 * ChatGPT and Claude do and this page did until then. While the member
 * hasn't scrolled up the view follows the newest words as they grow, until
 * the question reaches the top. Scrolling up (wheel, touch, keys, the
 * scrollbar) lets go, so the line being read never moves; a new question
 * takes hold again.
 */
function useFollowNewest(exchanges: readonly AskExchange[]) {
  const view = useRef<HTMLDivElement | null>(null);
  const [viewNode, setViewNode] = useState<HTMLDivElement | null>(null);
  const [threadNode, setThreadNode] = useState<HTMLDivElement | null>(null);
  const newest = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);

  const attachView = useCallback((node: HTMLDivElement | null) => {
    view.current = node;
    setViewNode(node);
  }, []);
  const attachNewest = useCallback((node: HTMLDivElement | null) => {
    newest.current = node;
  }, []);

  // The newest turn's top, or its last line at the bottom when it is taller
  // than the view; the browser stops at the end of the words, so a thread
  // that still fits doesn't move.
  const settle = useCallback(() => {
    const element = view.current;
    if (!element) return;
    const turn = newest.current;
    if (pinned.current && turn) {
      const top = offsetIn(element, turn);
      const to = Math.max(top, top + turn.scrollHeight - element.clientHeight);
      if (Math.abs(element.scrollTop - to) > 1) element.scrollTop = to;
    }
    lastTop.current = element.scrollTop;
  }, []);

  useEffect(() => {
    if (!viewNode || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(settle);
    observer.observe(viewNode);
    if (threadNode) observer.observe(threadNode);
    return () => observer.disconnect();
  }, [viewNode, threadNode, settle]);

  // A new question takes hold again and goes to the top of the view.
  const lastId = exchanges.at(-1)?.id ?? null;
  useLayoutEffect(() => {
    if (lastId === null) return;
    pinned.current = true;
    settle();
  }, [lastId, settle]);

  const unpin = useCallback(() => {
    pinned.current = false;
  }, []);
  const scrolled = useCallback(() => {
    const element = view.current;
    if (!element) return;
    // A move up is the member's: ours only ever go down to the newest words.
    if (element.scrollTop < lastTop.current - 1) pinned.current = false;
    lastTop.current = element.scrollTop;
  }, []);

  return {
    attachView,
    attachThread: setThreadNode,
    attachNewest,
    unpin,
    scrolled,
  };
}
