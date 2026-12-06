import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { ThreadRow } from "@repo/chat-core/blocks";
import { dayDividerLabel, type DecoratedRow } from "@repo/chat-core/grouping";
import {
  MARK_AS_READ_LABEL,
  NEW_MESSAGES_DIVIDER_LABEL,
  newMessagesCountLabel,
  newMessagesPillLabel,
  uncountedMessage,
  useNewMessages,
  type NewMessagesMark,
  type NewMessagesRow,
} from "@repo/hooks";
import { CHANNEL_VIEW_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { FOLLOW_ARRIVALS_WITHIN } from "@/lib/chat/use-jump-to-latest";
import { useJumpToMessage } from "@/lib/chat/use-jump-to-message";
import {
  color,
  elevation,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "../theme";
import { Button } from "../ui/button";
import { Symbol } from "../ui/symbol";
import { MessageRow, type RowKit } from "./message-row";
import { OverBackgroundContext } from "./over-background";

type Item = DecoratedRow<ThreadRow>;

/**
 * The list keeps the reader's place as rows land: an older page above, a
 * new message below while they are reading back (`useJumpToLatest` reads
 * the same line).
 */
const MAINTAIN_POSITION = {
  minIndexForVisible: 0,
  autoscrollToTopThreshold: FOLLOW_ARRIVALS_WITHIN,
} as const;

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
  olderMayHoldCursor,
  isLoadingOlder,
  olderError,
  loadOlder,
  follow,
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
   * Older history may hold the read cursor, for the "New" line alone: false
   * once the loaded window reaches back past it (`loadedReachesCursor`),
   * while scrolling up still pages on.
   */
  olderMayHoldCursor: boolean;
  isLoadingOlder: boolean;
  olderError: boolean;
  loadOlder: () => void;
  /**
   * Changes each time the member sends: the list goes to the newest first,
   * so their own message never lands out of sight, as today's chat does.
   */
  follow: number;
}) {
  // Newest first: the inverted list's order.
  const items = useMemo(() => [...rows].reverse(), [rows]);
  const { listRef, jumpToMessage, onScrollToIndexFailed } = useJumpToMessage<
    FlatList<Item>
  >(
    useMemo(() => items.map((item) => item.row), [items]),
    channelId,
  );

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
  });

  // The rows on screen, oldest first. FlatList refuses a new
  // `onViewableItemsChanged` after mount, so the pair is made once and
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
  const [viewability] = useState(() => ({
    viewabilityConfig: { itemVisiblePercentThreshold: 50 },
    onViewableItemsChanged: ({
      viewableItems,
    }: {
      viewableItems: { index: number | null; key: string }[];
    }) => {
      const shown = viewableItems.filter(
        (entry): entry is { index: number; key: string } =>
          typeof entry.index === "number",
      );
      if (shown.length === 0) return;
      // Newest first on the inverted list: the lowest index is the newest.
      const ordered = [...shown].sort((a, b) => a.index - b.index);
      viewableRef.current = {
        newest: ordered[0]!.key,
        oldest: ordered[ordered.length - 1]!.key,
      };
      report();
    },
  }));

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
      return (
        <View>
          {item.startsDay ? (
            <DayLine label={dayDividerLabel(item.row.message.created_at)} />
          ) : null}
          {dividerKey === key ? <NewLine /> : null}
          <MessageRow
            message={item.row.message}
            startsRun={item.startsRun || dividerKey === key}
            endsRun={endsRun}
            tombstone={item.row.visibility === "tombstone"}
            kit={kit}
          />
        </View>
      );
    },
    [dividerKey, items, kit],
  );

  // The member sent: back to the newest, at once, before their message
  // lands (`maintainVisibleContentPosition` would otherwise hold them
  // where they were reading).
  const followed = useRef(follow);
  useEffect(() => {
    if (followed.current === follow) return;
    followed.current = follow;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [follow, listRef]);

  const onEndReached = useCallback(() => {
    if (hasOlder && !isLoadingOlder && !olderError) loadOlder();
  }, [hasOlder, isLoadingOlder, olderError, loadOlder]);

  // The top of the inverted list: older history's state, then what is
  // held back from blocked members.
  const overBackground = useContext(OverBackgroundContext);
  const faint = [styles.faint, overBackground && styles.overBackground];
  const top = (
    <View style={styles.top}>
      {olderError ? (
        <View style={styles.olderFailed}>
          <Text style={faint}>{CHANNEL_VIEW_WORDS.olderFailed}</Text>
          <Button
            size="small"
            variant="quiet"
            label={CHANNEL_VIEW_WORDS.tryAgain}
            onPress={loadOlder}
          />
        </View>
      ) : null}
      {heldCount > 0 ? (
        <Text style={[faint, styles.centred]}>
          {MESSAGE_WORDS.hiddenCount(heldCount)}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.fill}>
      <FlatList
        key={channelId}
        ref={listRef}
        inverted
        data={items}
        keyExtractor={(item) => item.row.message.client_message_id}
        renderItem={renderItem}
        accessibilityLabel={CHANNEL_VIEW_WORDS.conversation(name)}
        ListFooterComponent={top}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        onScrollBeginDrag={unread.userScrolled}
        onScrollToIndexFailed={onScrollToIndexFailed}
        maintainVisibleContentPosition={MAINTAIN_POSITION}
        viewabilityConfigCallbackPairs={[viewability]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        indicatorStyle={scrollbar.indicatorOnPhone}
        contentContainerStyle={styles.content}
      />
      {unread.direction ? (
        <NewPill
          count={unread.count}
          direction={unread.direction}
          onJump={unread.jump}
          onMarkRead={unread.markRead}
        />
      ) : null}
    </View>
  );
}

function DayLine({ label }: { label: string }) {
  const overBackground = useContext(OverBackgroundContext);
  if (!label) return null;
  return (
    <View style={styles.line} accessibilityRole="header">
      <View style={styles.rule} />
      <Text style={[styles.lineWords, overBackground && styles.overBackground]}>
        {label}
      </Text>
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
  count,
  direction,
  onJump,
  onMarkRead,
}: {
  count: number;
  direction: "up" | "down";
  onJump: () => void;
  onMarkRead: () => void;
}) {
  return (
    <View
      style={[
        styles.pill,
        direction === "up" ? styles.pillUp : styles.pillDown,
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
  content: { paddingVertical: space[2] },
  top: { gap: space[2], paddingTop: space[2] },
  olderFailed: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[3],
  },
  faint: { ...text("meta"), color: color.textFaint },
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
  lineWords: { ...text("small", "semibold"), color: color.textFaint },
  /** Faint words over a chat background (`OverBackgroundContext`). */
  overBackground: { color: color.textMuted },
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
  pillUp: { top: space[2] },
  pillDown: { bottom: space[2] },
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
});
