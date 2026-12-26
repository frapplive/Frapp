import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import type { ThreadRow } from "@repo/chat-core/blocks";
import { dayDividerLabel, type DecoratedRow } from "@repo/chat-core/grouping";
import {
  arrivalDays,
  ASK_TURNS_ABOVE_ALL,
  MARK_AS_READ_LABEL,
  NEW_MESSAGES_DIVIDER_LABEL,
  newMessagesCountLabel,
  newMessagesPillLabel,
  placeMovedIn,
  uncountedMessage,
  useListMoving,
  useNewMessages,
  type MovedIn,
  type NewMessagesMark,
  type NewMessagesRow,
} from "@repo/hooks";
import {
  CHANNEL_VIEW_WORDS,
  CONTROL_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import { useThreadPlace } from "@/lib/chat/swipe-to-last";
import { FOLLOW_ARRIVALS_WITHIN } from "@/lib/chat/use-jump-to-latest";
import { useKeyboardDrag } from "@/lib/keyboard";
import {
  type JumpPlacement,
  useJumpToMessage,
} from "@/lib/chat/use-jump-to-message";
import {
  color,
  elevation,
  motion,
  radius,
  scrollbar,
  size,
  space,
  text,
  timing,
} from "@repo/theme/phone";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";
import { Button, IconButton } from "../ui/button";
import { Symbol } from "../ui/symbol";
import type { ConversationChecks } from "./conversation-checks";
import { useFloatingDay } from "./floating-day";
import {
  frameOf,
  placedOffset,
  placeInSeen,
  seenFrame,
  useHeldInView,
} from "./held-in-view";
import { MOVING_MS } from "@repo/hooks/chat-checks";
import type { JumpLanding, JumpNotice } from "@repo/hooks/message-jump";
import { ShowFromTopProvider } from "./show-from-top";
import type { AlbumOfferKit } from "./album-offer";
import { MessageRow, type RowKit } from "./message-row";
import { MovedInTile } from "./moved-in-tile";
import { useConversationRoom } from "./screen-channel";
import { AskPlacement, AskTurnsUnder } from "../ask/ask-in-channel";

type Item = DecoratedRow<ThreadRow>;

/**
 * The list keeps the reader's place as rows land: an older page above, a
 * new message below while they are reading back.
 */
const MAINTAIN_POSITION = {
  minIndexForVisible: 0,
  autoscrollToTopThreshold: FOLLOW_ARRIVALS_WITHIN,
} as const;

/**
 * The same, while the conversation is shorter than the screen: held to the
 * list's foot, the content's first view, whose start never moves. Held to a
 * row, as above, the list would be scrolled after the rows each time the free
 * space under them changes: the keyboard, a photo, the composer. It is given
 * to the scroll view alone (`renderShortScroll`), since the list counts from
 * its rows. Never left off instead: iOS compares the held view with where it
 * last saw it, so turning it on again would jump. The composer's room is
 * inside the foot for the same reason, in a long conversation too.
 */
const HOLD_FOOT = { minIndexForVisible: 0 } as const;

const renderShortScroll = (props: ScrollViewProps) => (
  <ScrollView {...props} maintainVisibleContentPosition={HOLD_FOOT} />
);

/** The shortest a row draws: one line of small words and the row's padding. */
const SHORTEST_ROW = (text("meta").lineHeight ?? 0) + space[0.5] * 2;

/**
 * How a drag down the messages puts the keyboard away: with the finger on
 * iOS, which the composer follows frame by frame (`KeyboardAvoidingArea`'s
 * `atScreenBottom`), and as the drag starts on Android, which has no
 * interactive dismissal (#8028).
 */
export function keyboardDismissFor(
  os: typeof Platform.OS,
): "interactive" | "on-drag" {
  return os === "ios" ? "interactive" : "on-drag";
}

/**
 * A conversation's messages on the phone (#6851, the phone's half of
 * R6Chat's timeline): newest at the foot, where it opens, a line for each
 * day, one face and name for each run of a sender's messages, and the "New"
 * line over the first message the member hasn't read, with a pill pointing
 * to it while it is off screen (`useNewMessages`, the rule web's timeline
 * and today's phone chat read).
 *
 * The list is inverted, so it opens at the newest without a scroll, and
 * speaks to `useNewMessages` in rows oldest first by turning each index
 * round against the row count. Scrolling up loads older messages.
 *
 * A conversation shorter than the screen starts under the header and grows
 * down (#9180): the list's foot takes the free space. Once it is taller than
 * the screen the newest rests over the composer.
 *
 * A message held for its sheet (`kit.heldId`) is kept in view above it
 * (#6990): the list's foot makes room the sheet's height while it is open,
 * and once the sheet settles the row is measured and, if the sheet hides
 * it, scrolled just clear of it (`held-in-view.ts`).
 *
 * It keeps the message at the top of the screen as the member's place, and
 * opened by the swipe left on the Chat list (`resume`, #7155) puts it back
 * there: `useThreadPlace`, the rule today's thread keeps (#6641).
 */
export function Timeline({
  channelId,
  name,
  rows,
  heldCount,
  kit,
  mark,
  onMarkRead,
  hasOlder,
  olderFillsIn,
  olderMayHoldCursor,
  isLoadingOlder,
  olderError,
  loadOlder,
  follow,
  landing = null,
  jumping = false,
  endJump,
  resume = false,
  movedIn,
  onVisibleMessages,
  dayHidden = false,
  noticeRoom = 0,
  albumOffer = null,
  typing = null,
  inFront,
  checks,
}: {
  channelId: string;
  /** The conversation's name, for a screen reader: "Brothers". */
  name: string;
  /** The rows, oldest first, as `decorateThread` gives them. */
  rows: readonly Item[];
  /** Messages from blocked members held back from these rows. */
  heldCount: number;
  kit: RowKit;
  /** What the unread count said as the conversation opened. */
  mark: NewMessagesMark | null;
  onMarkRead: () => void;
  /** Older history may exist: scrolling up pages it. */
  hasOlder: boolean;
  /**
   * A long conversation whose rows may not fill the screen until older ones
   * are read (`olderFillsIn`): it rests over the composer, never at the top.
   */
  olderFillsIn: boolean;
  /**
   * Older history may hold the read cursor, for the "New" line alone: false
   * once the loaded window reaches back past it (`loadedReachesCursor`),
   * while scrolling up still pages on.
   */
  olderMayHoldCursor: boolean;
  isLoadingOlder: boolean;
  olderError: boolean;
  loadOlder: () => void;
  /**
   * Goes up each time the member sends, from 0: the list goes to the newest
   * first, so their own message never lands out of sight, and stays there.
   */
  follow: number;
  /**
   * The message a jump reached (#6993, `useMessageJump`): scrolled to once
   * for each `key`, and lit while it is here.
   */
  landing?: JumpLanding | null;
  /**
   * A jump is under way or has just landed: it owns where the list opens, so
   * the "New" line isn't scrolled to over it.
   */
  jumping?: boolean;
  /** Ends a jump still looking for its message: the member has sent one. */
  endJump: () => void;
  /** Brought back by the swipe: opens at the member's place, if one is kept. */
  resume?: boolean;
  /**
   * The members who moved in lately, each drawn as a room tile where they
   * arrived (`placeMovedIn`); the chapter's default channel passes them
   * (Cutover 4.2, #6560).
   */
  movedIn?: readonly MovedIn[];
  /**
   * The messages at least half on screen now, each time that changes: the
   * Important strip marks the flagged ones seen as they scroll by (#7871,
   * `useImportantMessages().reportVisible`), as web's timeline does.
   */
  onVisibleMessages?: (ids: string[]) => void;
  /**
   * Another line holds the top of the messages (a jump's, the Important
   * line, the block list's): the floating day gives way to it.
   */
  dayHidden?: boolean;
  /**
   * How tall a notice that stays over the top of the messages is: the first
   * message starts under it, since a short conversation can't scroll clear.
   */
  noticeRoom?: number;
  /**
   * The album offer under a burst of the viewer's own photos (#6892): drawn
   * under the row whose message id is `anchorId`, and no other.
   */
  albumOffer?: { anchorId: string; kit: AlbumOfferKit } | null;
  /** Under the last message, in the list's foot: who is typing. */
  typing?: ReactNode;
  /** False while another screen is over the conversation: back is a new visit. */
  inFront: boolean;
  /** Told what this list does, for what the conversation checks about it. */
  checks: ConversationChecks;
}) {
  // Newest first: the inverted list's order.
  const items = useMemo(() => [...rows].reverse(), [rows]);
  // The day of the messages at the top of the screen, floating over them
  // once that day's own line has scrolled away (#6325, #7870).
  const floatingDay = useFloatingDay(rows, channelId);
  // It shows only while the reader scrolls: at rest it lay over the message
  // under it (#9021). A New pill pointing up keeps its place under the day
  // either way, so it never moves from under a press.
  const dayNamed = Boolean(floatingDay.label) && !dayHidden;
  const { moving, take, letGo: letGoOfList, moved } = useListMoving(channelId);
  // Drawn, never stored: no message row is written for a move-in. Placed by
  // the oldest-first index, as web's timeline places them.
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
  // The name and the composer float over the list's ends (#7834):
  // its content keeps their room, so the newest message rests over the
  // composer and the oldest under the header, and everything between
  // scrolls under both. A jump places its row in the part that shows
  // (`placeInSeen`). Read through a ref, so a measured header doesn't
  // make a new jump that effects would run again.
  const chrome = useConversationRoom();
  const chromeRef = useRef(chrome);
  useEffect(() => {
    chromeRef.current = chrome;
  }, [chrome]);
  // What the list has drawn: its own length, its foot's (the moved-in
  // tiles and the held message's room), and each row's by key. A jump to a
  // row drawn with every row under it is placed from these
  // (`placedOffset`), so a row near the newest message asked to the top of
  // the screen leaves the list at the newest message, rather than the
  // header's height past it, the newest messages under the composer.
  const drawn = useRef({
    list: 0,
    foot: 0,
    head: 0,
    content: 0,
    rows: new Map<string, number>(),
  });
  // Rows that all fit have one place to be. iOS can leave them scrolled past
  // it as the keyboard or a message's sheet closes, since it holds a row and
  // never checks the list's end, so once the sizes rest they are brought back.
  const offsetRef = useRef(0);
  const draggingRef = useRef(false);
  const heldRef = useRef(false);
  const settling = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bringBack = useRef(() => {});
  const settle = useCallback(() => {
    if (settling.current) clearTimeout(settling.current);
    settling.current = setTimeout(
      () => bringBack.current(),
      timing.chatFitsAgain,
    );
  }, []);
  useEffect(
    () => () => {
      if (settling.current) clearTimeout(settling.current);
    },
    [],
  );
  // Few enough rows that they may not fill the screen. They are all drawn in
  // the first pass, so a full conversation never rests at the top for a
  // moment while the rest of its rows draw; a longer one takes no part in
  // any of this.
  const { height: windowHeight } = useWindowDimensions();
  const mostShort = Math.ceil(windowHeight / SHORTEST_ROW);
  const mayBeShort = items.length <= mostShort && !olderFillsIn;
  // Whether the rows are taller than the screen, keyboard or not, once this
  // conversation's have been measured.
  const [measured, setMeasured] = useState({ channelId: "", tall: false });
  const isMeasured = measured.channelId === channelId;
  const short = mayBeShort && !(isMeasured && measured.tall);
  const onContentSizeChange = useCallback(
    (_width: number, height: number) => {
      drawn.current.content = height;
      settle();
      // A point more: Android measures in 32-bit numbers, and content as
      // tall as the list reads a hair over the window's own height.
      const tall = height > windowHeight + 1;
      setMeasured((was) =>
        was.channelId === channelId && was.tall === tall
          ? was
          : { channelId, tall },
      );
    },
    [windowHeight, channelId, settle],
  );
  // The reader is up the messages, so their place is held as in a long one:
  // the keyboard can leave a short conversation enough to scroll.
  const [awayIn, setAwayIn] = useState<string | null>(null);
  const holdsFoot = short && awayIn !== channelId;
  const noticeRef = useRef(noticeRoom);
  useEffect(() => {
    noticeRef.current = noticeRoom;
  }, [noticeRoom]);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const offsetOfRow = useCallback((index: number, placement: JumpPlacement) => {
    const { list, foot, head, rows: lengths } = drawn.current;
    const drawnItems = itemsRef.current;
    const lengthOf = (at: number) => {
      const item = drawnItems[at];
      return item ? lengths.get(item.row.message.client_message_id) : null;
    };
    const length = lengthOf(index);
    if (list <= 0 || length == null) return null;
    // Every row in sight: there is nowhere to scroll, and iOS would take the
    // list past its end if asked.
    const { top, bottom } = chromeRef.current;
    let whole: number | null =
      bottom + foot + head + space[2] + top + noticeRef.current;
    for (let at = 0; at < drawnItems.length && whole !== null; at += 1) {
      const each = lengthOf(at);
      whole = each == null || whole > list ? null : whole + each;
    }
    if (whole !== null && whole <= list) return 0;
    // The list's foot is its content's start: the composer's room, then
    // the foot, then the rows newest first.
    let start = bottom + foot;
    for (let at = 0; at < index; at += 1) {
      const under = lengthOf(at);
      if (under == null) return null;
      start += under;
    }
    return placedOffset({ start, length }, list, placement);
  }, []);
  const {
    listRef,
    jumpToMessage: jumpInList,
    onScrollToIndexFailed,
    placeAgain,
    letGo,
  } = useJumpToMessage<FlatList<Item>>(
    useMemo(() => items.map((item) => item.row), [items]),
    channelId,
    offsetOfRow,
  );
  const jumpToMessage = useCallback(
    (messageId: string, placement?: JumpPlacement) => {
      checks.letGo();
      return jumpInList(
        messageId,
        placement
          ? { ...placement, ...placeInSeen(placement, chromeRef.current) }
          : placeInSeen({ viewPosition: 0.5 }, chromeRef.current),
      );
    },
    [jumpInList, checks],
  );

  // Where the member left the conversation: the message at the top of the
  // screen, put back there unanimated when the swipe brings it back.
  const placeRowIds = useMemo(
    () => items.map((item) => item.row.message.id),
    [items],
  );
  const placeAtTop = useCallback(
    (messageId: string) =>
      jumpToMessage(messageId, { viewPosition: 1, animated: false }),
    [jumpToMessage],
  );
  // A card its reader opened (`useShowFromTop`): shown from its top once its
  // row has drawn at its new height, which is what places it.
  const opened = useRef<string | null>(null);
  const showFromTop = useCallback((messageId: string) => {
    opened.current = messageId;
  }, []);
  const place = useThreadPlace({
    channelId,
    resume,
    rowIds: placeRowIds,
    jumpTo: placeAtTop,
  });
  const placeViewableRef = useRef(place.onViewable);
  // Read by the viewability callback, which FlatList keeps from mount.
  const visibleRef = useRef(onVisibleMessages);
  useEffect(() => {
    visibleRef.current = onVisibleMessages;
  }, [onVisibleMessages]);
  useEffect(() => {
    placeViewableRef.current = place.onViewable;
  }, [place.onViewable]);

  const newRows = useMemo<NewMessagesRow[]>(
    () =>
      rows.map(({ row: { message, visibility } }) => ({
        id: message.client_message_id,
        createdAt: message.created_at,
        // A message still on its way is the member's own, as today's chat
        // counts it.
        own:
          message._status !== "confirmed" ||
          (kit.viewerId !== null && message.sender_id === kit.viewerId),
        silent: visibility === "tombstone" || message.is_deleted,
        uncounted: uncountedMessage(message),
      })),
    [rows, kit.viewerId],
  );

  const scrollToRow = useCallback(
    (index: number) => {
      const item = rows[index];
      // `viewPosition: 1` is the top of the screen on the inverted list.
      if (item) jumpToMessage(item.row.message.id, { viewPosition: 1 });
    },
    [rows, jumpToMessage],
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
    holdLanding: jumping || place.holdLanding,
    inFront,
  });

  // A jump's landing: once for each jump, to the row in the middle of the
  // screen, as web's lands it. A list drawn afresh under the same jump isn't
  // pulled back to the row while it is lit.
  const landingKey = landing?.key ?? null;
  const landingId = landing?.id ?? null;
  useEffect(() => {
    if (landingKey !== null && landingId !== null) jumpToMessage(landingId);
  }, [landingKey, landingId, jumpToMessage]);

  // The rows on screen, oldest first. FlatList refuses a new
  // `viewabilityConfigCallbackPairs` array after mount (it compares the array
  // itself, not its contents, and throws), so the array is made once and
  // reads the latest report and rows through refs. The rows on screen are
  // kept by key, not index: a page landing at either end (older history
  // above, a new message below while the member reads back) keeps the same
  // rows on screen, so the list reports nothing, yet shifts their indices.
  // Each change of rows finds them again by key and reports afresh.
  const reportRef = useRef(unread.reportRange);
  const rowsRef = useRef(rows);
  const viewableRef = useRef<{ newest: string; oldest: string } | null>(null);
  const [report] = useState(() => () => {
    const viewable = viewableRef.current;
    if (!viewable) return;
    const current = rowsRef.current;
    const indexOf = (key: string) =>
      current.findIndex((item) => item.row.message.client_message_id === key);
    const first = indexOf(viewable.oldest);
    const last = indexOf(viewable.newest);
    if (first >= 0 && last >= 0) reportRef.current(first, last);
  });
  useEffect(() => {
    reportRef.current = unread.reportRange;
    rowsRef.current = rows;
    report();
  }, [unread.reportRange, rows, report]);
  const [viewabilityPairs] = useState(() => [
    {
      viewabilityConfig: { itemVisiblePercentThreshold: 50 },
      onViewableItemsChanged: ({
        viewableItems,
      }: {
        viewableItems: { index: number | null; key: string; item?: Item }[];
      }) => {
        const shown = viewableItems.filter(
          (entry): entry is { index: number; key: string; item?: Item } =>
            typeof entry.index === "number",
        );
        visibleRef.current?.(
          shown.flatMap(({ item }) =>
            item && item.row.visibility !== "tombstone"
              ? [item.row.message.id]
              : [],
          ),
        );
        if (shown.length === 0) return;
        // Newest first on the inverted list: the lowest index is the newest.
        const ordered = [...shown].sort((a, b) => a.index - b.index);
        const top = ordered[ordered.length - 1]!;
        viewableRef.current = {
          newest: ordered[0]!.key,
          oldest: top.key,
        };
        // The place: the row at the top of the screen, unless the newest
        // row is in view.
        placeViewableRef.current(
          ordered[0]!.index === 0,
          top.item ? top.item.row.message.id : null,
        );
        report();
      },
    },
    ...floatingDay.pairs,
  ]);

  // The held message, kept above its sheet (#6990).
  const heldId = kit.heldId ?? null;
  useEffect(() => {
    heldRef.current = heldId !== null;
    if (heldId === null) settle();
  }, [heldId, settle]);
  useEffect(() => {
    bringBack.current = () => {
      const { list, content } = drawn.current;
      if (draggingRef.current || heldRef.current) return;
      if (list <= 0 || content <= 0 || content > list + 1) return;
      if (Math.abs(offsetRef.current) <= 1) return;
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    };
  }, [listRef]);
  const { wrap, heldRow, room } = useHeldInView(
    heldId,
    jumpToMessage,
    chromeRef,
  );

  // What the conversation's checks ask of the list, about a second after it
  // changes or the member sends. Never while it scrolls, which only leaves
  // the time.
  const rowViews = useRef(new Map<string, View>());
  const movedAt = useRef(-Infinity);
  const onScroll = useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      movedAt.current = performance.now();
      moved();
      const { y } = nativeEvent.contentOffset;
      offsetRef.current = y;
      setAwayIn(y > FOLLOW_ARRIVALS_WITHIN ? channelId : null);
    },
    [moved, channelId],
  );
  const { setList } = checks;
  useImperativeHandle(
    setList,
    () => ({
      rows: () => itemsRef.current.map(({ row }) => row).reverse(),
      placeOf: async (id) => {
        const view = rowViews.current.get(id) ?? null;
        const [list, row] = await Promise.all([
          frameOf(wrap.current),
          frameOf(view),
        ]);
        // Drawn, and the phone can't say where: all 0 is how it says so.
        if (!list || (view && !row?.height)) return null;
        return {
          row,
          seen: seenFrame(list, chromeRef.current),
          last: itemsRef.current[0]?.row.message.client_message_id === id,
        };
      },
      scrolling: () => performance.now() - movedAt.current < MOVING_MS,
    }),
    [wrap],
  );
  const newestRow = items[0]?.row.message.client_message_id;
  const oldestRow = items.at(-1)?.row.message.client_message_id;
  useEffect(
    () => checks.changed(),
    [checks, newestRow, oldestRow, items.length],
  );

  // Each tile under its own day: before the row's day line when it moved
  // in on the day above, with a day line of its own when its day is new.
  // `index` is oldest-first, as `placeMovedIn` places them.
  const movedInBefore = useCallback(
    (index: number) => {
      const placed = tiles?.get(index);
      if (!placed) return { tiles: null, rowDayDrawn: false };
      const { tiles: drawn, rowDayDrawn } = arrivalDays(
        placed,
        rows[index - 1]?.row.message.created_at,
        rows[index]?.row.message.created_at,
      );
      return {
        rowDayDrawn,
        tiles: drawn.map(({ arrival, dayLine }) => (
          <Fragment key={`moved-in:${arrival.id}`}>
            {dayLine ? <DayLine label={dayLine} /> : null}
            <MovedInTile arrival={arrival} />
          </Fragment>
        )),
      };
    },
    [tiles, rows],
  );

  const dividerKey = unread.dividerKey;
  const renderItem = useCallback(
    ({ item, index }: { item: Item; index: number }) => {
      const key = item.row.message.client_message_id;
      // The "New" line starts a run under it, so the row above it ends one.
      // Newest first: the row drawn below this one is the one before it.
      const newer = items[index - 1];
      const endsRun =
        item.endsRun ||
        (newer !== undefined &&
          newer.row.message.client_message_id === dividerKey);
      const held = item.row.message.id === heldId;
      const arrivals = movedInBefore(items.length - 1 - index);
      return (
        // The lines above a row share one view with it: an inverted list lays
        // a cell's own children out from the bottom, so as siblings the day
        // line drew under its row.
        <View
          ref={(view) => {
            if (view) rowViews.current.set(key, view);
            if (held) heldRow.current = view;
            return () => {
              rowViews.current.delete(key);
              if (held) heldRow.current = null;
            };
          }}
          collapsable={false}
          onLayout={(event) => {
            drawn.current.rows.set(key, event.nativeEvent.layout.height);
            placeAgain();
            if (opened.current === item.row.message.id) {
              opened.current = null;
              placeAtTop(item.row.message.id);
            }
          }}
        >
          {arrivals.tiles}
          {item.startsDay && !arrivals.rowDayDrawn ? (
            <DayLine label={dayDividerLabel(item.row.message.created_at)} />
          ) : null}
          {dividerKey === key ? <NewLine /> : null}
          <MessageRow
            message={item.row.message}
            startsRun={item.startsRun || dividerKey === key}
            endsRun={endsRun}
            tombstone={item.row.visibility === "tombstone"}
            kit={kit}
            lit={item.row.message.id === landingId}
            hints
            albumOffer={
              albumOffer && item.row.message.id === albumOffer.anchorId
                ? albumOffer.kit
                : null
            }
          />
          {/* What this member asked Frapp here, under the message newest
              when it was asked (#7370): in this row's cell, so it stays
              under it as new messages arrive. */}
          <AskTurnsUnder rowKey={key} />
        </View>
      );
    },
    [
      dividerKey,
      items,
      kit,
      landingId,
      heldId,
      heldRow,
      movedInBefore,
      albumOffer,
      placeAgain,
      placeAtTop,
    ],
  );

  const { userScrolled, sent } = unread;
  const { onScrollBeginDrag: placeScrollBeginDrag } = place;
  // The member sent: back to the newest, at once, before their message
  // lands (`maintainVisibleContentPosition` would otherwise hold them
  // where they were reading). Whatever was still to take the list elsewhere
  // is over first: the "New" line, a jump, the place the swipe brings back.
  // From 0, since they can send before the first rows are here to draw.
  const followed = useRef(0);
  useEffect(() => {
    if (followed.current === follow) return;
    followed.current = follow;
    sent();
    endJump();
    letGo();
    placeScrollBeginDrag();
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [follow, listRef, sent, endJump, letGo, placeScrollBeginDrag]);

  // The member's own drag ends the place's wait as well as the "New" line's,
  // and a jump's wait to be placed from the drawn rows.
  // A drag here is what may pull the keyboard down (`useKeyboardDrag`).
  const keyboardDrag = useKeyboardDrag();
  const { onScrollBeginDrag: keyboardDragBegins } = keyboardDrag;
  const onScrollBeginDrag = useCallback(() => {
    draggingRef.current = true;
    take();
    checks.letGo();
    keyboardDragBegins();
    letGo();
    userScrolled();
    placeScrollBeginDrag();
  }, [
    take,
    checks,
    keyboardDragBegins,
    letGo,
    userScrolled,
    placeScrollBeginDrag,
  ]);
  const { onScrollEndDrag: keyboardDragEnds } = keyboardDrag;
  const onScrollEndDrag = useCallback(() => {
    draggingRef.current = false;
    letGoOfList();
    keyboardDragEnds();
  }, [letGoOfList, keyboardDragEnds]);

  const onEndReached = useCallback(() => {
    if (hasOlder && !isLoadingOlder && !olderError) loadOlder();
  }, [hasOlder, isLoadingOlder, olderError, loadOlder]);

  // The list asks for older history once for each height its content has, and
  // content that doesn't fill it is always as tall as the list: a short
  // conversation asks for itself, a page at a time, until it fills or the
  // history runs out, as web's does.
  useEffect(() => {
    if (short && isMeasured) onEndReached();
  }, [short, isMeasured, items.length, onEndReached]);

  // The top of the inverted list: older history's state, then what is
  // held back from blocked members.
  const top = (
    <View
      style={styles.top}
      onLayout={(event) => {
        drawn.current.head = event.nativeEvent.layout.height;
        placeAgain();
      }}
    >
      {olderError ? (
        <View style={styles.olderFailed}>
          <Text style={styles.faint}>{CHANNEL_VIEW_WORDS.olderFailed}</Text>
          <Button
            size="small"
            variant="quiet"
            label={CHANNEL_VIEW_WORDS.tryAgain}
            onPress={loadOlder}
          />
        </View>
      ) : null}
      {heldCount > 0 ? (
        <Text style={[styles.faint, styles.centred]}>
          {MESSAGE_WORDS.hiddenCount(heldCount)}
        </Text>
      ) : null}
      <AskTurnsUnder rowKey={ASK_TURNS_ABOVE_ALL} />
    </View>
  );
  // Where what was asked here sits, by the rows' keys, oldest first.
  const askRows = useMemo(
    () =>
      rows.map(({ row }) => ({
        key: row.message.client_message_id,
        at: row.message.created_at,
      })),
    [rows],
  );

  return (
    <View ref={wrap} collapsable={false} style={styles.fill} testID="timeline">
      <ShowFromTopProvider value={showFromTop}>
        <AskPlacement channelId={channelId} rows={askRows}>
          <FlatList
            key={channelId}
            ref={listRef}
            inverted
            data={items}
            keyExtractor={(item) => item.row.message.client_message_id}
            renderItem={renderItem}
            accessibilityLabel={CHANNEL_VIEW_WORDS.conversation(name)}
            ListFooterComponent={top}
            // The foot of the inverted list: room for the sheet while a
            // message is held.
            ListHeaderComponent={
              <View
                onLayout={(event) => {
                  drawn.current.foot = event.nativeEvent.layout.height;
                  placeAgain();
                }}
              >
                {movedInBefore(rows.length).tiles}
                {typing}
                {room > 0 ? (
                  <View style={{ height: room }} testID="held-room" />
                ) : null}
              </View>
            }
            ListHeaderComponentStyle={[
              mayBeShort && styles.takesFreeSpace,
              { paddingBottom: chrome.bottom },
            ]}
            onLayout={(event) => {
              drawn.current.list = event.nativeEvent.layout.height;
              settle();
              placeAgain();
            }}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.5}
            onScroll={onScroll}
            onScrollBeginDrag={onScrollBeginDrag}
            onScrollEndDrag={onScrollEndDrag}
            onScrollToIndexFailed={onScrollToIndexFailed}
            initialNumToRender={mayBeShort ? mostShort : undefined}
            onContentSizeChange={onContentSizeChange}
            maintainVisibleContentPosition={
              holdsFoot ? undefined : MAINTAIN_POSITION
            }
            renderScrollComponent={holdsFoot ? renderShortScroll : undefined}
            viewabilityConfigCallbackPairs={viewabilityPairs}
            keyboardShouldPersistTaps="handled"
            // A drag down the messages takes the keyboard with it, as in
            // Messages. Android has no interactive dismissal: React Native
            // reads `interactive` there as `none`, and the keyboard stayed up
            // however far the member scrolled (#8028).
            keyboardDismissMode={keyboardDismissFor(Platform.OS)}
            indicatorStyle={scrollbar.indicatorOnPhone}
            // Flipped, as the list is: its bottom is the top of the screen.
            contentContainerStyle={[
              styles.content,
              mayBeShort && styles.takesFreeSpace,
              {
                paddingBottom: space[2] + chrome.top + noticeRoom,
              },
            ]}
            scrollIndicatorInsets={{ top: chrome.bottom, bottom: chrome.top }}
          />
        </AskPlacement>
      </ShowFromTopProvider>
      {dayNamed && moving ? (
        <FloatingDay label={floatingDay.label!} top={chrome.top + space[2]} />
      ) : null}
      {unread.direction ? (
        <NewPill
          chrome={chrome}
          count={unread.count}
          direction={unread.direction}
          underDay={dayNamed}
          onJump={unread.jump}
          onMarkRead={unread.markRead}
        />
      ) : null}
    </View>
  );
}

/**
 * What a jump that hasn't landed says (#6993), floating over the top of the
 * messages so nothing moves, as web's `JumpLine`: that it is looking, or why
 * it couldn't get there, with a way to stop. Each new line is said to a
 * screen reader, by hand, since iOS has no live region.
 */
export function JumpLine({
  notice,
  onDismiss,
}: {
  notice: JumpNotice | null;
  onDismiss: () => void;
}) {
  const line = notice?.line ?? null;
  const chrome = useConversationRoom();
  useEffect(() => {
    if (line) AccessibilityInfo.announceForAccessibility(line);
  }, [line]);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.jump, { top: chrome.top + space[2] }]}
    >
      {notice ? (
        <View style={styles.jumpNotice}>
          <Text style={styles.jumpWords}>{notice.line}</Text>
          <IconButton
            size="small"
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            onPress={onDismiss}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The floating day's height: one small line and its padding. */
const FLOATING_DAY_HEIGHT = (text("small").lineHeight ?? 0) + space[1] * 2;

/**
 * The floating day (#6325, #7870): the day line's own words in a small
 * float, centred at the top of the messages while they move. A label, not a
 * control: a press passes through it, and a screen reader reads the day line
 * instead.
 */
function FloatingDay({ label, top }: { label: string; top: number }) {
  return (
    <Animated.View
      entering={FadeIn.duration(motion.micro.duration)}
      exiting={FadeOut.duration(motion.micro.duration)}
      pointerEvents="none"
      style={[styles.jump, { top }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.floatingDay} testID="floating-day">
        <Text style={styles.floatingDayWords} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Animated.View>
  );
}

function DayLine({ label }: { label: string }) {
  if (!label) return null;
  return (
    <View style={styles.line} accessibilityRole="header">
      <View style={styles.rule} />
      <Text style={styles.lineWords}>{label}</Text>
      <View style={styles.rule} />
    </View>
  );
}

/** The line over the first message the member hasn't read (R6Chat). */
function NewLine() {
  return (
    <View
      style={styles.line}
      accessible
      accessibilityLabel={NEW_MESSAGES_DIVIDER_LABEL}
    >
      <View style={[styles.rule, styles.ruleStrong]} />
      <Text style={[styles.lineWords, styles.lineNew]}>
        {MESSAGE_WORDS.newDivider}
      </Text>
      <View style={[styles.rule, styles.ruleStrong]} />
    </View>
  );
}

/** Where the "New" line is while it is off screen, and Mark as read. */
function NewPill({
  chrome,
  count,
  direction,
  underDay,
  onJump,
  onMarkRead,
}: {
  /** It sits clear of the chrome over the list's ends. */
  chrome: { top: number; bottom: number };
  count: number;
  direction: "up" | "down";
  /** A day can float at the top, so a pill pointing up sits under it. */
  underDay: boolean;
  onJump: () => void;
  onMarkRead: () => void;
}) {
  return (
    <View
      style={[
        styles.pill,
        direction === "up"
          ? {
              top:
                chrome.top +
                space[2] +
                (underDay ? FLOATING_DAY_HEIGHT + space[2] : 0),
            }
          : { bottom: chrome.bottom + space[2] },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={newMessagesPillLabel(count, direction)}
        onPress={onJump}
        style={({ pressed }) => [styles.pillPart, pressed && styles.pressed]}
      >
        <Text style={styles.pillWords}>{newMessagesCountLabel(count)}</Text>
        <View style={direction === "up" ? styles.arrowUp : undefined}>
          <Symbol name="expand" size="small" tint={color.text} />
        </View>
      </Pressable>
      <View style={styles.pillRule} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MARK_AS_READ_LABEL}
        onPress={onMarkRead}
        style={({ pressed }) => [styles.pillPart, pressed && styles.pressed]}
      >
        <Text style={[styles.pillWords, styles.pillMuted]}>
          {MARK_AS_READ_LABEL}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The inverted list's content is flipped: this is its head, which the
  // header's room is added to. The composer's room (`composerAnatomy.above`,
  // #7626, and the floating foot, #7834) is under the list's foot.
  content: { paddingBottom: space[2] },
  // The content fills the list, and the list's foot fills the content.
  takesFreeSpace: { flexGrow: 1 },
  top: { gap: space[2], paddingTop: space[2] },
  olderFailed: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[3],
  },
  faint: { ...text("meta"), color: CONVERSATION_QUIET_INK },
  centred: { textAlign: "center" },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    paddingHorizontal: size.screenInset,
    marginTop: space[2.5],
    marginBottom: space[1.5],
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.line,
  },
  ruleStrong: { backgroundColor: color.lineStrong },
  lineWords: { ...text("small", "semibold"), color: CONVERSATION_QUIET_INK },
  lineNew: { color: color.text },
  pill: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  pillPart: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    height: size.controlSmall,
    paddingHorizontal: space[3],
  },
  pressed: { backgroundColor: color.fillActive },
  pillRule: {
    width: StyleSheet.hairlineWidth,
    height: space[4],
    backgroundColor: color.line,
  },
  pillWords: { ...text("small", "semibold"), color: color.text },
  pillMuted: { color: color.textMuted },
  arrowUp: { transform: [{ rotate: "180deg" }] },
  jump: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: size.screenInset,
    zIndex: 1,
  },
  jumpNotice: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    gap: space[2],
    paddingVertical: space[1],
    paddingRight: space[1],
    paddingLeft: space[3.5],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  jumpWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  floatingDay: {
    paddingVertical: space[1],
    paddingHorizontal: space[3],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  floatingDayWords: { ...text("small", "semibold"), color: color.textMuted },
});
