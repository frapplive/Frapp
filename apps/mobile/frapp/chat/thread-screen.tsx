import { failureLine } from "@repo/hooks/error-copy";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { useAiSurfaces } from "@/lib/ai/availability";
import { classifyMessage } from "@repo/chat-core/blocks";
import { channelClosedLine } from "@repo/chat-core/channel-closed";
import {
  type ComposerTarget,
  editTargetFor,
  targetDeleted,
} from "@repo/chat-core/composer-target";
import { FORMAL_CHAT_DENSITY } from "@repo/chat-core/density";
import { decorateThread } from "@repo/chat-core/grouping";
import { channelAllowsThreadReplies } from "@repo/chat-core/message-actions";
import { mayWriteAs } from "@repo/chat-core/message-menu";
import { reactionToggle } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MentionPick, MentionRolePick } from "@repo/validation";
import {
  conversationTitle,
  useComposerHold,
  useComposerSendLater,
  ConversationPeopleProvider,
  useConversationPeople,
  useConversationReaders,
  useMemberDisplayNames,
  useMyPermissions,
  useRosterCatchUp,
  useViewerUserId,
} from "@repo/hooks";
import { useThreadJump } from "@repo/hooks/thread-jump";
import { threadTitle } from "@repo/hooks/chat-row-facts";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useThreadMessages } from "@repo/hooks/thread-messages";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { useRosterLookups } from "@repo/hooks/use-roster-lookups";
import {
  can,
  isBetweenChapters,
  isDirectChannel,
  MESSAGE_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { useChatDensity } from "@/lib/chat/chat-density";
import {
  useHeldChannelMessage,
  useMessageThread,
} from "@/lib/chat/use-message-thread";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { useThreadRowWrites } from "@/lib/chat/use-thread-row-writes";
import { selectPostCapability } from "@/lib/chat/channel-list";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import { SeeReactionsContext } from "@/lib/chat/see-reactions";
import { useConnection } from "@/lib/connection/use-connection";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { useTapLeft, useTapTiming } from "@/lib/notifications/tap-timing";
import { color, size, space, text } from "@repo/theme/phone";
import { AskCardForms } from "../ask/ask-card-forms";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";
import { Button } from "@repo/ui/phone/button";
import { TopPlace } from "@repo/ui/phone/top-name";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import {
  ChannelMissing,
  ConversationFrame,
  ConversationStage,
  InRoom,
  useScreenChannel,
  type ScreenChannel,
  WithConversationRoom,
} from "./screen-channel";
import { Composer, type ComposerSend } from "./composer";
import { ComposerHeld, ComposerRefusal } from "./composer-box";
import { Scheduled } from "./scheduled";
import { useThreadAttach } from "./composer-attach";
import { useComposerMentions } from "@repo/hooks/composer-mentions";
import { MessageRow, type RowKit } from "./message-row";
import { useOpenFindTimeSchedule } from "./find-time-schedule";
import { useMessageActions } from "./message-actions";
import { HeldConversation, HeldScroll } from "./message-menu";
import { useForwardFromThread } from "./use-forward";
import { JumpLine } from "./jump-line";
import { TypingRow } from "./typing-row";
import { useReactorsSheet } from "./reactors-sheet";
import { useRowPeople } from "./row-people";

/**
 * Unsent replies, by member and thread, for the app's life: going back to
 * the channel and opening the thread again keeps what was being typed, as
 * web's pane does. Keyed by the member who typed it, as the channel's own
 * drafts are (`lib/chat/draft-store.ts`, #2228), so a phone handed to
 * someone else after a sign-out never shows them the last member's words.
 * Cleared when sent.
 */
const threadDrafts = new Map<string, string>();

/** Within this of the foot, a new reply keeps the list at its end. */
const AT_END_WITHIN = 80;

/**
 * A thread on the phone (#6979, the phone's half of R6Thread), pushed over
 * its channel: the phone has no room beside the conversation for web's
 * pane, so it is its own screen, with the back arrow and the swipe to the
 * channel, which stays mounted under it and so keeps its place. The words
 * and the order are web's `ThreadPane`'s: the first message, a line with how
 * many replied, "Load earlier replies", the replies, who is typing, and a
 * composer that replies in it, whose plus opens the GIF picker (#7037).
 * Its More holds Follow or Stop following.
 *
 * Today's thread underneath, not a copy of it: `useMessageThread` (its own
 * cache of replies fed by the open channel's realtime, the read cursor it
 * moves, the follow, who is typing) and `useThreadRowWrites`. Neither
 * subscribes or re-keys the channel's topic (realtime-resilience rules 1
 * and 2): the thread's listener goes when the screen does. Its connection
 * is the app-wide pill's only while it is in front (rule 5). A reply has no
 * outbox, so offline the composer holds and says why; a reply that failed
 * stays as a row with Retry (rule 6).
 */
export function ThreadScreen({
  channelId,
  rootId,
  messageId = null,
  onMessageSettled,
}: {
  channelId: string;
  rootId: string;
  /** The reply to open at (#8577): scrolled to and lit for a moment. */
  messageId?: string | null;
  /** Takes `message=` off the route once its jump is over. */
  onMessageSettled?: () => void;
}) {
  const { channel, channels } = useScreenChannel(channelId);
  useTapLeft(messageId);
  if (!channel) {
    return (
      <ConversationFrame>
        <ChannelMissing channels={channels} />
      </ConversationFrame>
    );
  }
  return (
    <ConversationPeopleProvider channel={channel}>
      <Thread
        key={rootId}
        channel={channel}
        rootId={rootId}
        messageId={messageId}
        onMessageSettled={onMessageSettled}
      />
    </ConversationPeopleProvider>
  );
}

function Thread({
  channel,
  rootId,
  messageId,
  onMessageSettled,
}: {
  channel: ScreenChannel;
  rootId: string;
  messageId: string | null;
  onMessageSettled?: () => void;
}) {
  const focused = useIsFocused();
  const channelId = channel.id;
  const viewerId = useViewerUserId();
  const between = isBetweenChapters(channel);
  const namesComing = useConversationPeople()?.coming === true;
  const names = useMemberDisplayNames();
  const thread = useMessageThread(channelId, rootId, viewerId);
  // The first message as the channel under this screen holds it, live
  // through the channel's realtime; the thread's own read while it doesn't.
  const heldRoot = useHeldChannelMessage(channelId, rootId);
  const root = heldRoot ?? thread.root;
  const writes = useThreadRowWrites({
    channelId,
    rootId,
    parentHeld: !!heldRoot,
    refreshRoot: thread.refreshRoot,
  });
  const { thread: blocked, blockState } = useThreadBlockList(
    thread.messages,
    viewerId,
  );
  const rows = useMemo(() => decorateThread(blocked.rows), [blocked.rows]);
  // The first message is read against the block list too, as each reply
  // is: a blocked member's draws as one line, and one the list can't vouch
  // for yet waits (fail closed), however the thread was reached.
  const rootView = root ? classifyMessage(root, blockState, viewerId) : null;

  // The app-wide pill says how this thread's link is while it is in front.
  useReportOpenChatTransport(focused ? thread.connection : null);

  // A reaction the server refused is already rolled back; say so once.
  const { reactionError, clearReactionError } = writes;
  useEffect(() => {
    if (!reactionError) return;
    errorToast({ line: reactionError, track: "thread-screen: reaction error" });
    clearReactionError();
  }, [reactionError, clearReactionError]);

  // A card's answer the server refused (a vote, a claim) is drawn nowhere
  // else: say so once, as the channel does.
  const { actionError, clearActionError } = writes;
  useEffect(() => {
    if (!actionError) return;
    errorToast({ line: actionError, track: "thread-screen: action error" });
    clearActionError();
  }, [actionError, clearActionError]);

  // As the channel: a card is answered where the conversation takes
  // answers, and counts who can read it.
  const capability = selectPostCapability(channel);
  const takesAnswers = !capability.isAuditLog && capability.takesCardAnswers;
  // Timed out or muted in the channel (#8299): the box takes the composer's
  // place, and replying and reacting go with it, as in the channel. A thread
  // closed to replies anyway keeps its own line, as on web, but for a stop,
  // which closes one between chapters to everyone.
  const hold = useComposerHold(channel);
  const repliesOpen = between
    ? capability.canPost
    : channelAllowsThreadReplies(channel);
  const held = repliesOpen || hold?.kind === "stop" ? hold : null;
  const canReply = repliesOpen && !held;
  // Where the member can't reply they can't react either, but for the
  // chapters under what their council announces.
  const canReact = canReply || (between && !hold);
  const { isOffline } = useConnection();

  // No member yet (the viewer still resolving): nothing is kept.
  const draftKey = viewerId ? `${viewerId}:${channelId}:${rootId}` : null;
  const [draft, setDraftState] = useState(
    () => (draftKey && threadDrafts.get(draftKey)) || "",
  );
  // The member resolved after the first frame, or changed: their own draft.
  const [loadedKey, setLoadedKey] = useState(draftKey);
  if (loadedKey !== draftKey) {
    setLoadedKey(draftKey);
    setDraftState((draftKey && threadDrafts.get(draftKey)) || "");
  }
  const setDraft = useCallback(
    (body: string) => {
      setDraftState(body);
      if (!draftKey) return;
      if (body) threadDrafts.set(draftKey, body);
      else threadDrafts.delete(draftKey);
    },
    [draftKey],
  );

  // A reply that didn't send stays as a row with Retry; the toast says why.
  const notSent = useCallback((error: string | null) => {
    if (error)
      errorToast({
        line: `${SIDE_PANE_WORDS.replyNotSent} ${error}`,
        track: "thread-screen: reply not sent",
      });
  }, []);

  const people = useRowPeople({
    channelId,
    messages: thread.messages,
    viewerId,
  });
  const picked = useChatDensity(channelId);
  const density = channel.display_locked ? FORMAL_CHAT_DENSITY : picked;
  const { react, unreact, act } = writes;
  const { retry, discard } = thread;
  const readerIds = useConversationReaders(channel);
  const scheduleFindTime = useOpenFindTimeSchedule(channel, readerIds);
  const toggleReaction = useMemo(
    () => reactionToggle(viewerId, react, unreact),
    [viewerId, react, unreact],
  );
  // Who reacted (#6627), on the first message and every reply.
  const reactable = useThreadMessages(root, thread.messages);
  // As the channel: a new member is named above their reply. The channel's
  // own catch-up never sees replies, nor a first message it doesn't hold.
  useRosterCatchUp([], reactable);
  // Edit (#7667): the message being changed waits in the composer, as
  // in the channel (#6990), and saves through the thread's writes, which
  // name the row's home: the first message edits as a channel post, a
  // reply as a reply. While a save is out it waits for the answer,
  // so nothing else is opened over it.
  const [editing, setEditing] = useState<Extract<
    ComposerTarget,
    { kind: "edit" }
  > | null>(null);
  const [out, setOut] = useState(0);
  const startEdit = useCallback(
    (message: ChatMessage) => setEditing(editTargetFor(message)),
    [],
  );
  // A message deleted underneath its edit takes the edit with it.
  if (targetDeleted(editing, reactable)) setEditing(null);
  const { edit: editRow } = writes;
  const saveEdit = useCallback(
    (
      messageId: string,
      text: string,
      mentionPicks: MentionPick[],
      rolePicks: MentionRolePick[],
    ) => {
      setOut((count) => count + 1);
      return editRow(messageId, text, mentionPicks, rolePicks).finally(() =>
        setOut((count) => count - 1),
      );
    },
    [editRow],
  );
  const cancelEdit = useCallback(() => setEditing(null), []);
  // Forward (#7667): the conversation picked opens with the message
  // waiting above its composer; this one, by going back to it.
  const forwardTo = useForwardFromThread(channelId);
  // The press-and-hold menu (#7590), the channel's own rows for a thread:
  // no Reply (a reply here is the composer) and nothing pinned or marked
  // unread; Edit, Forward and Flag write through the thread (#7667), as
  // web's thread pane. Its picker is the chips' + too (#6967).
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const { nameFor, isMember, markDeparted } = useRosterLookups();
  const isAuditLog = channel.is_audit_log === true;
  const channelCanPost = isAuditLog
    ? false
    : !hold &&
      (between
        ? capability.canPost
        : (channel.can_post ?? !channel.is_read_only));
  const canPostFor = useCallback(
    (message: ChatMessage) =>
      mayWriteAs(message.id, rootId, { canPost: channelCanPost, canReply }),
    [rootId, channelCanPost, canReply],
  );
  const messageActions = useMessageActions({
    channelId,
    viewerId,
    messages: reactable,
    blockState,
    canPost: canPostFor,
    canReply: false,
    canManage: between
      ? channel.can_remove === true
      : can("channels:manage", permissions),
    isAuditLog,
    canReact,
    bubbles: density === "bubbles",
    toggleReaction,
    setPinned: null,
    remove: writes.remove,
    markUnread: null,
    forwardTo: between ? null : forwardTo,
    startEdit: out > 0 ? null : startEdit,
    channel,
    permissions,
    isMember,
    onNotAMember: markDeparted,
    nameFor,
    flag: writes.flag,
    removePreview: writes.removePreview,
    // As the channel's: a card closes early where it takes answers.
    closeCard: takesAnswers ? writes.closeCard : null,
  });
  const { openActions, heldShift, heldStill } = messageActions;
  const picker = {
    open: messageActions.pickReaction,
    node: messageActions.node,
  };

  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      density,
      ...people,
      // A reply holds no thread of its own.
      openThread: null,
      canReact,
      blockState,
      toggleReaction,
      retry: (message: ChatMessage) =>
        void retry(message.client_message_id).then(({ error }) =>
          notSent(error),
        ),
      discard: (message: ChatMessage) => discard(message.client_message_id),
      // A card here is answered as in the channel (#7036): nothing in the
      // audit log or an archived conversation (the server refuses it too).
      act: takesAnswers
        ? (message: ChatMessage, actionType: string, payload) =>
            void act(message.id, actionType, payload)
        : null,
      readerIds,
      scheduleFindTime,
      openActions,
    }),
    [
      openActions,
      viewerId,
      density,
      people,
      canReact,
      blockState,
      toggleReaction,
      retry,
      discard,
      notSent,
      takesAnswers,
      act,
      readerIds,
      scheduleFindTime,
    ],
  );

  const mentionTargets = useMentionTargets();
  const reactors = useReactorsSheet({
    scope: `${channelId}:${rootId}`,
    messages: reactable,
    blockState,
    viewerId,
    faceOf: people.faceOf,
  });

  // A new reply keeps the list at its end while the member is there; the
  // first replies to load put it there.
  const list = useRef<ScrollView>(null);
  const atEnd = useRef(true);

  // A reply the route names (#8577), as web's pane opens one: once its row is
  // drawn, scroll to it and light it.
  const { jumping, drawnIds, olderFailed, readOlder } = useThreadJump({
    named: messageId === rootId ? null : messageId,
    hasRoot: !!root,
    thread,
    rows: blocked.rows,
    failed: Boolean(thread.repliesError) && rows.length === 0,
    onSettled: onMessageSettled,
  });
  useTapTiming(messageId, jumping, drawnIds);
  const { landing } = jumping;
  // Where each reply sits in the list, for a landing to scroll to: its row
  // may be measured before or after the jump reaches it, so both ask.
  const places = useRef(new Map<string, { y: number; height: number }>());
  const view = useRef({ height: 0, top: 0, bottom: 0 });
  const contentHeight = useRef(0);
  const landed = useRef<number | null>(null);
  const goToLanding = useCallback(() => {
    if (!landing || landed.current === landing.key) return;
    const place = places.current.get(landing.id);
    if (!place || view.current.height === 0) return;
    landed.current = landing.key;
    // In the middle of what shows between the header and the composer.
    const { height, top, bottom } = view.current;
    const shown = height - top - bottom;
    const y = Math.max(
      0,
      place.y - top - Math.max(0, shown - place.height) / 2,
    );
    // The reader is where the row put them, not always at the newest. Said
    // here, since a list already in that place sends no scroll to say so.
    const all = contentHeight.current;
    atEnd.current =
      all >= place.y + place.height && all - y - height < AT_END_WITHIN;
    list.current?.scrollTo({ y, animated: false });
  }, [landing]);
  useEffect(goToLanding, [goToLanding]);

  // The line under the first message: the thread's own count while older
  // replies aren't loaded yet, else the replies held. Unsent ones never
  // count, as web's reads it.
  const shown = Math.max(
    thread.messages.filter((m) => m._status === "confirmed").length,
    root?.thread?.reply_count ?? 0,
  );
  const following = thread.followState === "following";

  const { setFollow } = thread;
  const more: MenuEntry[] = [
    {
      label: following ? SIDE_PANE_WORDS.unfollow : SIDE_PANE_WORDS.follow,
      icon: following ? "unfollow" : "follow",
      checked: following,
      onSelect: () =>
        void setFollow(following ? "none" : "following").catch(
          (error: unknown) =>
            errorToast({
              line: failureLine(error, SIDE_PANE_WORDS.followFailed),
              track: "thread-screen: follow failed",
            }),
        ),
    },
  ];

  const { send } = thread;
  const keepAtEnd = useCallback(() => {
    atEnd.current = true;
  }, []);
  const { attach: threadAttach, takeReady: takeReadyPhotos } = useThreadAttach({
    channelId,
    rootId,
    sendGif: thread.sendGif,
    onSent: keepAtEnd,
    notSent,
  });
  const sendDraft = useCallback(
    ({ body, mentionPicks, rolePicks }: ComposerSend) => {
      // Refused before it becomes a row (signed out): the words stay.
      if (!viewerId) return;
      const attachments = takeReadyPhotos();
      setDraft("");
      atEnd.current = true;
      // A reply keeps no draft record, so its `@` and `+` picks last as long
      // as the screen does (#6996); a failed reply's picks and attachments are
      // held for its Retry by `send` (#3835).
      void send(
        body,
        undefined,
        mentionPicks,
        undefined,
        rolePicks,
        attachments,
      ).then(({ error }) => notSent(error));
    },
    [viewerId, takeReadyPhotos, setDraft, send, notSent],
  );
  // Send later from the reply box schedules into this thread (#5005).
  const sendLater = useComposerSendLater(channelId, isOffline, rootId);
  const askAccess = useAiSurfaces().askAccess;
  const askHere = useMemo(
    () => ({ access: askAccess, busy: false }),
    [askAccess],
  );
  const composerMentions = useComposerMentions(channelId);

  let body;
  if (!root && thread.metaError) {
    body = (
      <InRoom style={styles.center}>
        <ErrorCard
          title={SIDE_PANE_WORDS.threadFailed}
          error={thread.metaError}
          onRetry={thread.retryLoad}
        />
      </InRoom>
    );
  } else if (!root || rootView === "held" || namesComing) {
    body = (
      <InRoom>
        <Skeleton label={SIDE_PANE_WORDS.threadLoading}>
          <SkeletonRow />
          <SkeletonRow width="short" />
        </Skeleton>
      </InRoom>
    );
  } else {
    body = (
      <MentionChipTargetsContext.Provider value={mentionTargets}>
        <SeeReactionsContext.Provider value={reactors.open}>
          <PickReactionContext.Provider value={picker.open}>
            <WithConversationRoom>
              {(room) => (
                <HeldConversation shift={heldShift} held={heldStill}>
                  <HeldScroll
                    ref={list}
                    accessibilityLabel={SIDE_PANE_WORDS.thread}
                    style={styles.fill}
                    // The name and the composer float over its ends
                    // (#7834): it keeps their room, and scrolls under both.
                    contentContainerStyle={{
                      paddingTop: space[1.5] + room.top,
                      paddingBottom: room.bottom,
                    }}
                    scrollIndicatorInsets={{
                      top: room.top,
                      bottom: room.bottom,
                    }}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    scrollEventThrottle={64}
                    onScroll={({ nativeEvent }) => {
                      const { contentOffset, contentSize, layoutMeasurement } =
                        nativeEvent;
                      atEnd.current =
                        contentSize.height -
                          contentOffset.y -
                          layoutMeasurement.height <
                        AT_END_WITHIN;
                    }}
                    onLayout={({ nativeEvent }) => {
                      const { height } = nativeEvent.layout;
                      const shorter = height < view.current.height;
                      view.current = {
                        height,
                        top: room.top,
                        bottom: room.bottom,
                      };
                      // The keyboard takes its height from the list's, so the
                      // newest reply stays over the composer as it opens. Not
                      // as it closes: a drag up the replies closes it, and the
                      // list must follow the finger.
                      if (shorter && atEnd.current)
                        list.current?.scrollToEnd({ animated: false });
                      goToLanding();
                    }}
                    onContentSizeChange={(_, height) => {
                      contentHeight.current = height;
                      if (atEnd.current)
                        list.current?.scrollToEnd({ animated: false });
                    }}
                  >
                    <MessageRow
                      message={root}
                      startsRun
                      endsRun
                      tombstone={rootView === "tombstone"}
                      kit={kit}
                    />
                    <ReplyLine count={shown} />
                    {thread.hasOlder ? (
                      <View style={styles.earlier}>
                        <Button
                          variant="quiet"
                          label={SIDE_PANE_WORDS.earlierReplies}
                          pending={thread.isLoadingOlder}
                          onPress={() => {
                            atEnd.current = false;
                            void readOlder();
                          }}
                        />
                        {olderFailed ? (
                          <Text style={styles.earlierFailed}>
                            {SIDE_PANE_WORDS.earlierFailed}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                    {thread.repliesError && rows.length === 0 ? (
                      <ErrorCard
                        title={SIDE_PANE_WORDS.threadFailed}
                        error={thread.repliesError}
                        onRetry={thread.retryLoad}
                      />
                    ) : thread.isLoading && rows.length === 0 ? (
                      <Skeleton label={SIDE_PANE_WORDS.threadLoading}>
                        <SkeletonRow />
                      </Skeleton>
                    ) : rows.length === 0 && blocked.heldCount === 0 ? (
                      <EmptyPlace place="thread" />
                    ) : null}
                    {blocked.heldCount > 0 ? (
                      <Text style={styles.held}>
                        {MESSAGE_WORDS.hiddenCount(blocked.heldCount)}
                      </Text>
                    ) : null}
                    {rows.map(({ row, startsRun, endsRun }) => (
                      <View
                        key={row.message.client_message_id}
                        onLayout={({ nativeEvent: { layout } }) => {
                          places.current.set(row.message.id, layout);
                          if (row.message.id === landing?.id) goToLanding();
                        }}
                      >
                        <MessageRow
                          message={row.message}
                          startsRun={startsRun}
                          endsRun={endsRun}
                          tombstone={row.visibility === "tombstone"}
                          kit={kit}
                          lit={row.message.id === landing?.id}
                        />
                      </View>
                    ))}
                    <TypingRow
                      typingUsers={thread.typingUsers}
                      blockState={blockState}
                      viewerId={viewerId}
                      onTypists={null}
                    />
                  </HeldScroll>
                </HeldConversation>
              )}
            </WithConversationRoom>
          </PickReactionContext.Provider>
        </SeeReactionsContext.Provider>
      </MentionChipTargetsContext.Provider>
    );
  }

  const direct = isDirectChannel(channel);
  const where = direct
    ? conversationTitle(channel, viewerId, names.byId)
    : channel.name;
  const footWith = (over: ReactNode) =>
    canReply ? (
      <Composer
        over={over}
        placeholder={SIDE_PANE_WORDS.threadPlaceholder}
        draft={draft}
        onDraft={setDraft}
        onSend={sendDraft}
        canSend={!!viewerId}
        mentions={composerMentions}
        error={null}
        hold={isOffline ? SIDE_PANE_WORDS.offline : null}
        onTyping={thread.emitTyping}
        attach={threadAttach}
        target={editing}
        onCancelTarget={cancelEdit}
        onSaveEdit={saveEdit}
        // A thread's words are its own: they never land in the
        // channel's, and a direct conversation's are never tidied.
        dictation={{
          key: `${channelId}|${rootId}`,
          tidy: !direct && !between,
        }}
        // A reply naming `@Frapp` has nowhere to draw the answer, so
        // it is held with where to ask instead (#7370).
        ask={between ? null : askHere}
        sendLater={between ? null : sendLater}
      />
    ) : held ? (
      <ComposerHeld hold={held} over={over} />
    ) : (
      <ComposerRefusal line={channelClosedLine(channel)} over={over} />
    );
  return (
    <AskCardForms>
      <ConversationFrame
        backTo={direct ? where : `# ${where}`}
        header={
          <TopPlace
            // The first message's first line (`threadTitle`), "Thread" without.
            title={
              threadTitle(root, blockState, viewerId) ?? SIDE_PANE_WORDS.thread
            }
            place={
              direct
                ? SIDE_PANE_WORDS.threadWith(where)
                : SIDE_PANE_WORDS.threadIn(where)
            }
            entries={more}
          />
        }
      >
        <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
          <ConversationStage
            foot={
              between ? (
                footWith(null)
              ) : (
                <Scheduled channelId={channelId} threadRootId={rootId}>
                  {footWith}
                </Scheduled>
              )
            }
          >
            {body}
            <JumpLine notice={jumping.notice} onDismiss={jumping.dismiss} />
          </ConversationStage>
        </KeyboardAvoidingArea>
        {reactors.sheet}
        {picker.node}
      </ConversationFrame>
    </AskCardForms>
  );
}

/** Under the first message: how many replied, between two rules (R6Thread). */
function ReplyLine({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <View style={styles.replyLine}>
      <View style={styles.rule} />
      <Text style={styles.replyCount}>{MESSAGE_WORDS.replies(count)}</Text>
      <View style={styles.rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { justifyContent: "center" },
  replyLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    marginVertical: space[3],
    paddingHorizontal: size.screenInset,
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.line,
  },
  replyCount: { ...text("small", "semibold"), color: CONVERSATION_QUIET_INK },
  earlier: { alignItems: "center", gap: space[1], paddingVertical: space[1] },
  earlierFailed: { ...text("meta"), color: color.bad },
  held: {
    ...text("meta"),
    color: CONVERSATION_QUIET_INK,
    textAlign: "center",
    paddingVertical: space[2],
  },
});
