"use client";

import { jumpToLatestLabel } from "@repo/chat-core/jump-to-latest";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { dayDividerLabel, type DecoratedRow } from "@repo/chat-core/grouping";
import type { ThreadRow } from "@repo/chat-core/blocks";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  ASK_TURNS_ABOVE_ALL,
  arrivalDays,
  placeAskTurns,
  MARK_AS_READ_LABEL,
  NEW_MESSAGES_DIVIDER_LABEL,
  newMessagesCountLabel,
  newMessagesPillLabel,
  placeMovedIn,
  uncountedMessage,
  useNewMessages,
  type MovedIn,
  type NewMessagesMark,
  type AskPostStage,
  type NewMessagesRow,
} from "@repo/hooks";
import { CHANNEL_VIEW_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";
import type { JumpLanding } from "./message-jump";
import { scrollWithin } from "../ui/scroll-within";
import type { AlbumOfferKit } from "./album-offer";
import { useFloatingDay } from "./floating-day";
import { MessageRow, type RowKit } from "./message-row";
import { MovedInTile } from "./moved-in-tile";
import { ChannelAskTurn, useChannelAskTurns } from "../ask/ask-in-channel";

/** How near the top an older page starts loading, in pixels. */
const LOAD_OLDER_WITHIN = 400;
/** How near the bottom still counts as reading the newest. */
const AT_BOTTOM_WITHIN = 80;

/**
 * A conversation's messages, oldest at the top and the newest at the
 * bottom, where it opens (R6Chat): a line for each day, one face and name
 * for each run of a sender's messages, and the "New" line over the first
 * message the member hasn't read, with a pill pointing to it while it is
 * off screen (`useNewMessages`, as today's chat has it).
 *
 * Scrolling up loads older messages and keeps the reader's place. While the
 * reader is at the newest, a new message keeps them there.
 */
export function Timeline({
  channelId,
  name,
  rows,
  heldCount,
  kit,
  byId,
  receipt,
  albumOffer,
  addingAgendaId = null,
  mark,
  onMarkRead,
  hasOlder,
  olderMayHoldCursor,
  isLoadingOlder,
  olderError,
  loadOlder,
  landing = null,
  jumping = false,
  footer,
  movedIn,
  askPost = null,
  onVisibleMessages,
  dayHidden = false,
}: {
  channelId: string;
  /** The conversation's name, for a screen reader: "Brothers". */
  name: string;
  rows: readonly DecoratedRow<ThreadRow>[];
  /** Messages from blocked members held back from these rows. */
  heldCount: number;
  kit: RowKit;
  /** Loaded messages by id, used to resolve reply parents at the row boundary. */
  byId?: ReadonlyMap<string, ChatMessage>;
  /** Single-row read receipt for the viewer's last message in a DM. */
  receipt?: { messageId: string; status: ConversationReadStatus } | null;
  /** Single-row photo-burst album offer anchored to one message. */
  albumOffer?: { anchorId: string; kit: AlbumOfferKit } | null;
  /** Message id currently being added to the meeting agenda, if any. */
  addingAgendaId?: string | null;
  /** What the unread count said as the conversation opened. */
  mark: NewMessagesMark | null;
  onMarkRead: () => void;
  /** Older history may exist: scrolling up pages it. */
  hasOlder: boolean;
  /**
   * Older history may hold the read cursor, for the "New" line alone: false
   * once the loaded window reaches back past it (`loadedReachesCursor`),
   * while scrolling up still pages on. The phone's timeline takes the same
   * pair.
   */
  olderMayHoldCursor: boolean;
  isLoadingOlder: boolean;
  olderError: boolean;
  loadOlder: () => void;
  /**
   * The message a jump reached (`useMessageJump`): scrolled to once for
   * each `key`, and lit while it is here.
   */
  landing?: JumpLanding | null;
  /**
   * A jump to one message owns this open, landed or still looking: the
   * "New" line is drawn where it is and never scrolled to over the jump
   * (`useNewMessages`' `holdLanding`, as today's timeline passes it).
   */
  jumping?: boolean;
  /** Under the last message: who is typing. */
  footer?: ReactNode;
  /**
   * The members who moved in lately, each drawn as a room tile where they
   * arrived (`placeMovedIn`); the chapter's default channel passes them.
   */
  movedIn?: readonly MovedIn[];
  /** "Post for everyone here" under what this member asked Frapp here (#7370). */
  askPost?: AskPostStage | null;
  /**
   * The messages at least half on screen now, each time that changes: the
   * Important strip marks the flagged ones seen as they scroll by (#7871,
   * `useImportantMessages().reportVisible`).
   */
  onVisibleMessages?: (ids: string[]) => void;
  /**
   * Another line holds the top of the messages (a jump's, the Important
   * line): the floating day gives way to it.
   */
  dayHidden?: boolean;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  // The day of the messages at the top, floating over them once that day's
  // own line has scrolled away (#6325, #7870), as today's chat does.
  const floatingDay = useFloatingDay(rows);
  // The day floats at the top; a New pill pointing up stacks under it
  // (components.md § Floating day).
  const dayShown = Boolean(floatingDay.label) && !dayHidden;
  const { scrollerRef: dayScrollerRef, measure: measureDay } = floatingDay;
  const scrollerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scroller.current = node;
      dayScrollerRef(node);
    },
    [dayScrollerRef],
  );
  const atBottom = useRef(true);
  // Where this timeline last put the scroll when it followed the newest
  // (#8076). A scroll event that finds the list still there was this
  // timeline's own, not the reader's: rows that grew below it since (an Ask
  // answer streaming in) must not read as the reader having left the bottom.
  const pinnedTop = useRef<number | null>(null);
  const pinToBottom = useCallback((node: HTMLDivElement) => {
    node.scrollTop = node.scrollHeight;
    pinnedTop.current = node.scrollTop;
  }, []);
  // Read by `report`, which keeps one identity across renders.
  const rowsRef = useRef(rows);
  const visibleRef = useRef(onVisibleMessages);
  useLayoutEffect(() => {
    rowsRef.current = rows;
    visibleRef.current = onVisibleMessages;
  }, [rows, onVisibleMessages]);
  // Drawn, never stored: no message row is written for a move-in.
  const tiles = useMemo(
    () =>
      movedIn?.length
        ? placeMovedIn(
            rows.map(({ row }) => row.message.created_at),
            movedIn,
            { hasOlder },
          )
        : null,
    [rows, movedIn, hasOlder],
  );
  // Each tile under its own day: before the row's day line when it moved in
  // on the day above, with a day line of its own when its day is new.
  const movedInBefore = (index: number) => {
    const placed = tiles?.get(index);
    if (!placed) return { tiles: null, rowDayDrawn: false };
    const { tiles: drawn, rowDayDrawn } = arrivalDays(
      placed,
      rows[index - 1]?.row.message.created_at,
      rows[index]?.row.message.created_at,
    );
    const rowCreated = rows[index]?.row.message.created_at;
    const rowDay = rowCreated ? dayDividerLabel(rowCreated) : null;
    return {
      rowDayDrawn,
      tiles: drawn.map(({ arrival, dayLine }) => (
        <Fragment key={`moved-in:${arrival.id}`}>
          {dayLine ? (
            <DayLine
              label={dayLine}
              // Only the row's own day is the row's day line: a tile's
              // earlier day isn't the one the float stands in for.
              index={dayLine === rowDay ? index : undefined}
            />
          ) : null}
          <MovedInTile arrival={arrival} />
        </Fragment>
      )),
    };
  };
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  // What this member asked Frapp here (#7370), each under the message that
  // was newest when it was asked (`placeAskTurns`), for them alone: drawn,
  // never one of the rows, so the new-messages count and the jumps are the
  // messages' alone.
  const askTurns = useChannelAskTurns(channelId);
  // Asking is sending (#8076): a turn this member has just asked here takes
  // the timeline to the bottom and keeps it there while the answer streams
  // in, as their own sent message does, so no Jump pill covers it. Turns
  // already there when the channel opens are not new.
  const seenTurns = useRef<{ channel: string | null; ids: Set<string> }>({
    channel: null,
    ids: new Set(),
  });
  useLayoutEffect(() => {
    const seen = seenTurns.current;
    const fresh = seen.channel === (channelId ?? null);
    const asked = askTurns.some((turn) => !seen.ids.has(turn.id));
    seenTurns.current = {
      channel: channelId ?? null,
      ids: new Set(askTurns.map((turn) => turn.id)),
    };
    if (!fresh || !asked) return;
    const node = scroller.current;
    atBottom.current = true;
    setAwayFromBottom(false);
    if (node) pinToBottom(node);
  }, [askTurns, channelId, pinToBottom]);
  const askTurnsByRow = useMemo(
    () =>
      placeAskTurns(
        rows.map(({ row }) => ({
          key: row.message.client_message_id,
          at: row.message.created_at,
        })),
        askTurns,
      ),
    [rows, askTurns],
  );
  // A row with the "New" line, a moved-in tile or one of this member's Ask
  // turns drawn above it starts a run, so the row above ends one: Bubbles
  // rounds that bubble and draws its face, and the row under names its
  // sender again (§11 § Bubbles).
  const breaksAbove = (index: number) => {
    const row = rows[index];
    if (!row || index === 0) return false;
    const above = rows[index - 1]!.row.message.client_message_id;
    return (
      unread.dividerKey === row.row.message.client_message_id ||
      !!tiles?.get(index) ||
      (askTurnsByRow.get(above)?.length ?? 0) > 0
    );
  };
  const turnsUnder = (key: string) =>
    askTurnsByRow
      .get(key)
      ?.map((turn) => (
        <ChannelAskTurn key={turn.id} id={turn.id} post={askPost} />
      ));

  const newRows = useMemo<NewMessagesRow[]>(
    () =>
      rows.map(({ row }) => ({
        id: row.message.client_message_id,
        createdAt: row.message.created_at,
        own: !!kit.viewerId && row.message.sender_id === kit.viewerId,
        silent: row.visibility === "tombstone" || row.message.is_deleted,
        uncounted: uncountedMessage(row.message),
      })),
    [rows, kit.viewerId],
  );

  const scrollToRow = useCallback(
    (index: number, block: ScrollLogicalPosition = "start") => {
      const node = scroller.current?.querySelector<HTMLElement>(
        `[data-row-index="${index}"]`,
      );
      scrollWithin(node, { block, container: scroller.current });
    },
    [],
  );

  const unread = useNewMessages({
    channelKey: channelId,
    mark,
    rows: newRows,
    hasOlder: olderMayHoldCursor,
    isLoadingOlder,
    olderError,
    scrollToRow,
    loadOlder,
    onMarkRead,
    holdLanding: jumping,
  });
  const { reportRange, userScrolled } = unread;

  // Where the reader is, for holding it when older rows land above.
  const before = useRef<{ first: string | null; height: number; top: number }>({
    first: null,
    height: 0,
    top: 0,
  });

  // How to scroll to a message's row, for the landing below. Kept in a ref,
  // in a layout effect, so the landing's own effect can read today's rows
  // without running again each time they change.
  const toMessage = useRef<((messageId: string) => void) | null>(null);
  useLayoutEffect(() => {
    toMessage.current = (messageId: string) => {
      const index = rows.findIndex(({ row }) => row.message.id === messageId);
      if (index < 0) return;
      userScrolled();
      // The reader is where the jump put them, not at the newest: a photo
      // loading or a new message must not pull them back down.
      atBottom.current = false;
      pinnedTop.current = null;
      scrollToRow(index, "center");
      const node = scroller.current;
      if (node) {
        before.current.height = node.scrollHeight;
        before.current.top = node.scrollTop;
      }
    };
  }, [rows, scrollToRow, userScrolled]);

  // Reports which rows are at least half on screen, the rule both apps
  // count a row as seen by.
  const report = useCallback(() => {
    const node = scroller.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    let first = -1;
    let last = -1;
    const seen: string[] = [];
    for (const item of node.querySelectorAll<HTMLElement>("[data-row-index]")) {
      const rect = item.getBoundingClientRect();
      const shown =
        Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
      if (rect.height > 0 && shown >= rect.height / 2) {
        const index = Number(item.dataset.rowIndex);
        if (first < 0) first = index;
        last = index;
        const entry = rowsRef.current[index];
        if (entry && entry.row.visibility !== "tombstone") {
          seen.push(entry.row.message.id);
        }
      }
    }
    if (first >= 0) reportRange(first, last);
    visibleRef.current?.(seen);
  }, [reportRange]);

  const onScroll = () => {
    const node = scroller.current;
    if (!node) return;
    const fromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    const ownScroll =
      atBottom.current &&
      pinnedTop.current !== null &&
      Math.abs(node.scrollTop - pinnedTop.current) < 1;
    if (ownScroll) {
      // Still where this timeline put it: what grew below since is followed.
      if (fromBottom >= 1) pinToBottom(node);
    } else {
      pinnedTop.current = null;
      atBottom.current = fromBottom < AT_BOTTOM_WITHIN;
    }
    // Where the reader is, for holding it when older rows land above.
    before.current.height = node.scrollHeight;
    before.current.top = node.scrollTop;
    setAwayFromBottom(!atBottom.current);
    if (
      node.scrollTop < LOAD_OLDER_WITHIN &&
      hasOlder &&
      !isLoadingOlder &&
      !olderError
    ) {
      loadOlder();
    }
    report();
    measureDay();
  };

  // Keeps the reader's place as older messages land above, and the newest
  // in sight as new ones land below while they were reading the newest.
  const firstKey = rows[0]?.row.message.client_message_id ?? null;
  const lastKey = rows.at(-1)?.row.message.client_message_id ?? null;
  // Each conversation opens at its newest message, unless the "New" line
  // takes it there first. Declared before the
  // effect below, so on opening that one records the first rows after this
  // reset and holds the reader's place from the first older page on.
  useLayoutEffect(() => {
    atBottom.current = true;
    before.current = { first: null, height: 0, top: 0 };
    const node = scroller.current;
    if (node) pinToBottom(node);
  }, [channelId, pinToBottom]);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const was = before.current;
    if (was.first !== null && firstKey !== was.first && rows.length > 0) {
      // Older rows were put above: hold what was on screen where it was.
      node.scrollTop = was.top + (node.scrollHeight - was.height);
    } else if (atBottom.current) {
      pinToBottom(node);
    }
    before.current = {
      first: firstKey,
      height: node.scrollHeight,
      top: node.scrollTop,
    };
    report();
  }, [firstKey, lastKey, rows.length, report, pinToBottom]);

  // Rows that don't fill the list can't be scrolled, so scrolling up never
  // asks for older history: a conversation holding one new message drew
  // that message alone (#7421). Older pages are read until the list
  // fills or the history runs out, as a list scrolled to its top reads them.
  // The check runs when the rows or the history's state change, and when the
  // list's size does (below), not on every render: the caller's `loadOlder`
  // may be a new function each time.
  const fillIfShort = useRef(() => {});
  useEffect(() => {
    fillIfShort.current = () => {
      const node = scroller.current;
      // A hidden pane (a conversation under its thread in a narrow window)
      // lays nothing out. Its 0 of 0 is not a short list: reading on there
      // would page the whole history in behind the thread.
      if (!node || node.clientHeight === 0) return;
      if (!hasOlder || isLoadingOlder || olderError) return;
      if (node.scrollHeight <= node.clientHeight) loadOlder();
    };
  });
  useEffect(() => {
    fillIfShort.current();
  }, [rows.length, hasOlder, isLoadingOlder, olderError]);

  // A jump's landing: once for each jump, and after the two effects above,
  // so a timeline drawn afresh opens on the message and not at its newest.
  // A new message or an older page doesn't run it again, so the reader is
  // never pulled back to the row while it is lit.
  const landingKey = landing?.key ?? null;
  const landingId = landing?.id ?? null;
  useLayoutEffect(() => {
    if (landingKey !== null && landingId !== null) {
      toMessage.current?.(landingId);
    }
  }, [landingKey, landingId]);

  // The rows' own height changes (a photo loading, a reaction), and the
  // pane's (the reply strip opening, the composer growing), keep the newest
  // in sight while the reader is there.
  useEffect(() => {
    const node = scroller.current;
    const list = node?.firstElementChild;
    if (!node || !list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (atBottom.current) pinToBottom(node);
      before.current.height = node.scrollHeight;
      before.current.top = node.scrollTop;
      // A pane shown again, or a taller window, may leave the rows short.
      fillIfShort.current();
    });
    observer.observe(list);
    observer.observe(node);
    return () => observer.disconnect();
  }, [pinToBottom]);

  const toLatest = () => {
    const node = scroller.current;
    if (!node) return;
    userScrolled();
    atBottom.current = true;
    pinToBottom(node);
  };

  return (
    <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        onWheel={userScrolled}
        onTouchMove={userScrolled}
        onKeyDown={userScrolled}
        className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:px-pane-pad"
      >
        <div
          role="list"
          aria-label={CHANNEL_VIEW_WORDS.conversation(name)}
          className="fr:flex fr:min-h-full fr:flex-col fr:justify-end fr:pt-4 fr:pb-1"
        >
          {olderError ? (
            <div className="fr:flex fr:items-center fr:justify-center fr:gap-3 fr:py-3 fr:text-meta fr:text-text-muted">
              {CHANNEL_VIEW_WORDS.olderFailed}
              <Button size="small" variant="quiet" onClick={loadOlder}>
                {CHANNEL_VIEW_WORDS.tryAgain}
              </Button>
            </div>
          ) : null}
          {heldCount > 0 ? (
            <p className="fr:m-0 fr:py-2 fr:text-center fr:text-meta fr:text-text-faint">
              {MESSAGE_WORDS.hiddenCount(heldCount)}
            </p>
          ) : null}
          {turnsUnder(ASK_TURNS_ABOVE_ALL)}
          {rows.map((decorated, index) => {
            const { row } = decorated;
            const key = row.message.client_message_id;
            const replyParent = byId
              ? row.message.reply_to_id
                ? (byId.get(row.message.reply_to_id) ?? null)
                : null
              : undefined;
            const rowReceipt =
              receipt !== undefined
                ? row.message.id === receipt?.messageId
                  ? receipt.status
                  : null
                : undefined;
            const rowAlbumOffer =
              albumOffer !== undefined
                ? row.message.id === albumOffer?.anchorId
                  ? albumOffer.kit
                  : null
                : undefined;
            const arrivals = movedInBefore(index);
            return (
              <Fragment key={key}>
                {arrivals.tiles}
                {decorated.startsDay && !arrivals.rowDayDrawn ? (
                  <DayLine
                    label={dayDividerLabel(row.message.created_at)}
                    index={index}
                  />
                ) : null}
                {unread.dividerKey === key ? <NewLine /> : null}
                <div data-row-index={index}>
                  <MessageRow
                    message={row.message}
                    startsRun={
                      decorated.startsRun ||
                      unread.dividerKey === key ||
                      breaksAbove(index)
                    }
                    endsRun={decorated.endsRun || breaksAbove(index + 1)}
                    tombstone={row.visibility === "tombstone"}
                    lit={row.message.id === landingId}
                    replyParent={replyParent}
                    receipt={rowReceipt}
                    albumOffer={rowAlbumOffer}
                    agendaPending={addingAgendaId === row.message.id}
                    hints
                    kit={kit}
                  />
                </div>
                {turnsUnder(key)}
              </Fragment>
            );
          })}
          {movedInBefore(rows.length).tiles}
          {footer}
        </div>
      </div>
      {dayShown ? <FloatingDay label={floatingDay.label!} /> : null}
      {unread.direction ? (
        <NewPill
          count={unread.count}
          direction={unread.direction}
          underDay={dayShown}
          onJump={unread.jump}
          onMarkRead={unread.markRead}
        />
      ) : awayFromBottom ? (
        <div className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:bottom-2 fr:flex fr:justify-center">
          <Button
            size="small"
            variant="quiet"
            onClick={toLatest}
            className="fr:pointer-events-auto fr:bg-float fr:shadow-bar"
          >
            <S.arrowDown aria-hidden="true" className="fr:size-icon-small" />
            {jumpToLatestLabel(false)}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const RULE_CLASS = "fr:h-px fr:flex-1";

/**
 * The floating day (#6325, #7870): the day line's own words in a small
 * float, centred at the top of the messages. A label, not a control: the
 * pointer passes through it, and a screen reader reads the day line.
 */
function FloatingDay({ label }: { label: string }) {
  return (
    <div
      aria-hidden="true"
      data-slot="floating-day"
      className="fr:pointer-events-none fr:absolute fr:top-2 fr:left-1/2 fr:z-sticky fr:-translate-x-1/2 fr:rounded-group fr:border fr:border-line fr:bg-float fr:px-3 fr:py-1 fr:text-small fr:font-semibold fr:whitespace-nowrap fr:text-text-muted fr:shadow-bar"
    >
      {label}
    </div>
  );
}

function DayLine({ label, index }: { label: string; index?: number }) {
  if (!label) return null;
  return (
    <div
      data-day-line={index}
      className="fr:mt-2.5 fr:mb-1.5 fr:flex fr:items-center fr:gap-3.5 fr:text-small fr:font-semibold fr:text-text-faint"
    >
      <span className={cn(RULE_CLASS, "fr:bg-line")} />
      {label}
      <span className={cn(RULE_CLASS, "fr:bg-line")} />
    </div>
  );
}

/** The line over the first message the member hasn't read (R6Chat). */
function NewLine() {
  return (
    <div
      role="separator"
      aria-label={NEW_MESSAGES_DIVIDER_LABEL}
      className="fr:mt-2.5 fr:mb-1.5 fr:flex fr:items-center fr:gap-3.5 fr:text-small fr:font-semibold fr:text-text"
    >
      <span className={cn(RULE_CLASS, "fr:bg-line-strong")} />
      {MESSAGE_WORDS.newDivider}
      <span className={cn(RULE_CLASS, "fr:bg-line-strong")} />
    </div>
  );
}

const PILL_PART_CLASS = cn(
  "fr:flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-1.5 fr:border-0 fr:bg-transparent fr:px-3 fr:text-small fr:font-semibold fr:whitespace-nowrap fr:hover:bg-fill-active",
  FOCUS_CLASS,
);

/** Where the "New" line is while it is off screen, and Mark as read. */
function NewPill({
  count,
  direction,
  underDay,
  onJump,
  onMarkRead,
}: {
  count: number;
  direction: "up" | "down";
  /** The floating day is showing, so a pill pointing up sits under it. */
  underDay: boolean;
  onJump: () => void;
  onMarkRead: () => void;
}) {
  const Arrow = direction === "up" ? S.arrowUp : S.arrowDown;
  return (
    <div
      className={cn(
        "fr:absolute fr:left-1/2 fr:z-sticky fr:flex fr:-translate-x-1/2 fr:items-center fr:overflow-hidden fr:rounded-button fr:border fr:border-line fr:bg-float fr:shadow-bar",
        direction === "down"
          ? "fr:bottom-2"
          : underDay
            ? "fr:top-10"
            : "fr:top-2",
      )}
    >
      <button
        type="button"
        aria-label={newMessagesPillLabel(count, direction)}
        onClick={onJump}
        className={cn(PILL_PART_CLASS, "fr:text-text")}
      >
        {newMessagesCountLabel(count)}
        <Arrow aria-hidden="true" className="fr:size-icon-small" />
      </button>
      <span aria-hidden="true" className="fr:h-4 fr:w-px fr:bg-line" />
      <button
        type="button"
        onClick={onMarkRead}
        className={cn(PILL_PART_CLASS, "fr:text-text-muted")}
      >
        {MARK_AS_READ_LABEL}
      </button>
    </div>
  );
}
