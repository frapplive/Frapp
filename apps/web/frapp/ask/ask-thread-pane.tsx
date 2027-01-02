"use client";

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
  useAskAttachKinds,
  useAskAttachments,
  useAskOpenedRecord,
  useAskStarter,
  useAskSuggestions,
  useMyPermissions,
  useViewerDisplayName,
  useViewerUserId,
  type AskExchange,
  type AskOptions,
  type AskThreadFrom,
  type AskThreadPlace,
} from "@repo/hooks";
import {
  ASK_COPY,
  askStillThinking,
  ASK_THREADS_COPY,
  can,
  OFFLINE_WORD,
  type AskSuggestion,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Crest } from "@repo/ui/web/crest";
import type { ShellPanelView } from "../shell/shell-panel";
import { cn } from "../ui/cn";
import { growField } from "@repo/ui/web/grow-field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, paneEdgeClass } from "../ui/pane";
import { usePanelEscape } from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonWords } from "@repo/ui/web/skeleton";
import { AskTurn } from "./ask-answer";
import { FORM_IN_CARD } from "./ask-card";
import { ASK_COLUMN_CLASS } from "./ask-column";
import { AskField } from "./ask-field";
import { AskStart } from "./ask-start";
import type { AskLight } from "@repo/theme/tokens";
import { useMeetGate } from "./meet-dialog";
import { IntelligenceMark } from "@repo/ui/web/intelligence-mark";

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
 * One thread with Frapp Intelligence, beside the page (#7365, #7997, #8548,
 * #9151), its field always at the foot and Frapp's gold light rising from
 * under it. A blank one greets the member over what they could ask; after its
 * first question it is one column of turns, named in its header by the thread's
 * name, which is the member's own words and so never a press name.
 *
 * Mounted afresh for each thread (its owner keys it): what is typed, what is
 * attached to it and where it was scrolled are the thread's own (`useAsk`), so
 * it opens as it was left.
 */
export function AskThreadPane({
  view,
  beside,
  back,
  onAllThreads,
  onNew,
  onClose,
}: {
  view: Extract<ShellPanelView, { kind: "thread" }>;
  /** The record the page beside has open: the first chip of a thread started from none, unless Search started it. */
  beside: AskThreadFrom | null;
  /** In a window too narrow for both: back to the page, in place of close. */
  back: { to: string; onBack: () => void } | null;
  onAllThreads: () => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const thread = useAsk(view.key);
  const { exchanges, working, reading } = thread;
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
  const starting = reading === "ready" && exchanges.length === 0;
  const opening = useAskStarter({
    userId: useViewerUserId(),
    open: true,
    empty: starting,
    canAct,
    store: ASK_STARTER_STORE,
  });
  const [draft, setDraftState] = useState(() => thread.draft());
  const setDraft = (text: string) => {
    setDraftState(text);
    thread.keepDraft(text);
  };
  const pane = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // The record rides along with each question until its X takes it off; the
  // plus adds more (`useAskAttachments`).
  const attach = useAskAttachments(
    useAskOpenedRecord(thread.from ?? (thread.searched ? null : beside)),
    thread.field,
  );
  const attachKinds = useAskAttachKinds();
  // Beside the page it is a side pane; over it, in a window too narrow for
  // both, it takes the page's room as any pane with a back arrow does.
  const paneWidth = back ? "fill" : "side";

  // The field takes the focus each time the thread is opened. A thread that is gone has
  // none, so the pane takes it and Escape still closes it.
  const gone = reading === "gone";
  useEffect(() => {
    (field.current ?? pane.current)?.focus({ preventScroll: true });
  }, [gone, view]);

  // The field grows with what is typed.
  useLayoutEffect(() => {
    growField(field.current);
  }, [draft]);

  const options = (): AskOptions => ({
    // The list of actions only words the opening: a request typed before it
    // arrives, or after it failed to load, must still come back as a card.
    actions: mayAct,
    cardEdits: true,
    attached: attach.chips,
    photos: attach.photos.ready(),
    gate: ensureConsent,
    save: true,
  });
  const { isOffline } = useNetwork();
  // A suggestion pressed while offline is still asked, and says it failed.
  const held = working || reading !== "ready" || attach.photos.unmet !== null;

  function send() {
    if (!draft.trim() || held) return;
    const text = draft;
    const sending = options();
    setDraft("");
    attach.sent();
    void thread.ask(text, sending);
  }

  function pick(suggestion: AskSuggestion) {
    // A photo still going up would be dropped by the send.
    if (held) return;
    // A question can name a record someone else wrote, so it is sent as a
    // suggestion; the one request holds none and goes like typed words.
    const sending = { ...options(), suggested: !suggestion.request };
    attach.sent();
    void thread.ask(suggestion.text, sending);
  }

  const { attachView, attachThread, attachNewest, unpin, scrolled } =
    useFollowNewest(exchanges, thread);

  const onKeyDown = usePanelEscape(onClose);
  const light: AskLight = working ? "thinking" : starting ? "start" : "rest";
  return (
    <Pane
      ref={pane}
      width={paneWidth}
      tabIndex={-1}
      aria-label={ASK_COPY.name}
      className={cn("fr:outline-none", LIGHT_CLASSES[light])}
      onKeyDown={onKeyDown}
    >
      <PaneHeader
        compact
        stacked
        title={ASK_COPY.name}
        titleMark={<IntelligenceMark size="title" />}
        meta={thread.title ?? undefined}
        arrow={back ?? undefined}
        action={
          <>
            <IconButton
              symbol="history"
              label={ASK_THREADS_COPY.title}
              onClick={onAllThreads}
            />
            {/* Nothing to start over from before the first question (R11Start). */}
            {starting ? null : <NewThreadButton onClick={onNew} />}
          </>
        }
        onClose={back ? undefined : onClose}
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
        {reading === "loading" ? (
          <ThreadBars />
        ) : reading === "failed" ? (
          <div className={cn(ASK_COLUMN_CLASS, "fr:pt-2")}>
            <ErrorCard
              title={ASK_THREADS_COPY.openFailed}
              onRetry={thread.readAgain}
              retryLabel={ASK_THREADS_COPY.tryAgain}
            />
          </div>
        ) : gone ? (
          <div className={ASK_COLUMN_CLASS}>
            <EmptyLine line={ASK_THREADS_COPY.gone} flush />
          </div>
        ) : starting ? (
          <div className={cn(ASK_COLUMN_CLASS, "fr:flex fr:grow fr:flex-col")}>
            <AskStart
              displayName={displayName}
              mode={opening.mode}
              onStarterShown={opening.starterShown}
              canAct={canAct}
              suggestions={suggestions}
              onPick={pick}
            />
          </div>
        ) : (
          <div
            ref={attachThread}
            className={cn(
              ASK_COLUMN_CLASS,
              "fr:flex fr:flex-col fr:gap-8 fr:pt-2",
            )}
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
                    cards={thread}
                    busy={working && exchange.phase !== "working"}
                    onRetry={() => void thread.retry(exchange.id, options())}
                    onThinkHarder={() =>
                      void thread.retry(exchange.id, {
                        ...options(),
                        effort: "more",
                      })
                    }
                    onAnswerConsent={() =>
                      void thread.retry(exchange.id, options())
                    }
                  />
                </div>
              );
            })}
            {/* Under the newest answer, never over the field (#7739). */}
            {askStillThinking(exchanges.at(-1)) ? null : (
              <p className="fr:m-0 fr:flex fr:items-center fr:gap-3 fr:text-meta fr:text-text-muted">
                <Crest size="end" />
                {ASK_COPY.disclaimer}
              </p>
            )}
          </div>
        )}
      </div>
      {gone ? null : (
        <div
          className={cn(
            "fr:shrink-0 fr:pt-2 fr:pb-5",
            paneEdgeClass(paneWidth),
          )}
        >
          <div className={ASK_COLUMN_CLASS}>
            <AskField
              field={field}
              value={draft}
              onChange={setDraft}
              onSend={send}
              onStop={working ? thread.stop : null}
              // A thread whose turns aren't here yet holds Send. An allowance
              // used is the server's to say each time, so Send never waits on
              // a stale one after it is back.
              unmet={
                reading === "ready" ? (isOffline ? OFFLINE_WORD : null) : ""
              }
              attach={attach}
              attachKinds={attachKinds}
            />
          </div>
        </div>
      )}
      {consentDialog}
    </Pane>
  );
}

/** Frapp's gold light at the pane's foot (`askLight`). */
const LIGHT_CLASSES: Record<AskLight, string> = {
  start: "fr:bg-ask-light-start",
  thinking: "fr:bg-ask-light-thinking",
  rest: "fr:bg-ask-light-rest",
};

/** New thread, the same quiet button wherever threads are shown. */
export function NewThreadButton({ onClick }: { onClick: () => void }) {
  return (
    <IconButton
      symbol="compose"
      label={ASK_COPY.new_thread}
      onClick={onClick}
    />
  );
}

/** A kept thread while it is read: a question, and the answer under it. */
function ThreadBars() {
  return (
    <Skeleton
      label="Loading this thread"
      className={cn(ASK_COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-3 fr:pt-2")}
    >
      <div className="fr:h-control fr:w-3/5 fr:self-end fr:rounded-group fr:bg-raised" />
      <div>
        <SkeletonWords width="full" />
        <SkeletonWords width="long" />
        <SkeletonWords width="medium" />
      </div>
    </Skeleton>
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
 * takes hold again. A card's open form (`ask-card.tsx`) holds the view still.
 *
 * A thread opened again while the app runs is where it was left: at the
 * line it was scrolled to, or still following the newest.
 */
function useFollowNewest(
  exchanges: readonly AskExchange[],
  {
    place,
    keepPlace,
  }: {
    place: () => AskThreadPlace | null;
    keepPlace: (place: AskThreadPlace) => void;
  },
) {
  const view = useRef<HTMLDivElement | null>(null);
  const [viewNode, setViewNode] = useState<HTMLDivElement | null>(null);
  const [threadNode, setThreadNode] = useState<HTMLDivElement | null>(null);
  const newest = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);
  const answering = useRef(false);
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
    const form = element.querySelector(`[${FORM_IN_CARD}]`);
    // A card's form open keeps the thread still under it, unless a question
    // asked since is being answered and nobody is in the form.
    if (form && (!answering.current || form.contains(document.activeElement))) {
      return;
    }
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

  // A new question takes hold again and goes to the top of the view. The
  // first turns drawn are the thread opening, so they go to where it was.
  const lastId = exchanges.at(-1)?.id ?? null;
  const working = exchanges.at(-1)?.phase === "working";
  useLayoutEffect(() => {
    answering.current = working;
  }, [working]);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (lastId === null) return;
    const left = opened.current ? null : place();
    opened.current = true;
    pinned.current = left?.atEnd ?? true;
    if (left && !left.atEnd && view.current) view.current.scrollTop = left.top;
    settle();
  }, [lastId, place, settle]);

  const unpin = useCallback(() => {
    pinned.current = false;
  }, []);
  const scrolled = useCallback(() => {
    const element = view.current;
    if (!element) return;
    // A move up is the member's: ours only ever go down to the newest words.
    if (element.scrollTop < lastTop.current - 1) pinned.current = false;
    lastTop.current = element.scrollTop;
    if (newest.current) {
      keepPlace({ top: element.scrollTop, atEnd: pinned.current });
    }
  }, [keepPlace]);

  return {
    attachView,
    attachThread: setThreadNode,
    attachNewest,
    unpin,
    scrolled,
  };
}
