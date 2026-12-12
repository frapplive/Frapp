import { firstParam } from "@/lib/route-params";
import { isSettingsChannel } from "@repo/hooks/channel-access";
import { channelSettingsRoute } from "@/lib/chat/channel-settings-route";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useScreenBelow } from "@/lib/back-target";
import { goBackTo } from "@/lib/href";
import {
  Alert,
  AppState,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  MASKED_RELOAD_FAILED_BODY,
  MASKED_RELOAD_FAILED_TITLE,
} from "@repo/chat-core/block-copy";
import {
  isBlockableSender,
  visibleTypingUsers,
  withForwardedMasked,
  type ThreadRow,
} from "@repo/chat-core/blocks";
import { forwardTargetOf } from "@repo/chat-core/forward";
import {
  drawnInConversation,
  loadedReachesCursor,
} from "@repo/chat-core/deleted";
import {
  channelAllowsReplies,
  channelAllowsThreads,
  messageCanStartThread,
  messageGifToFavorite,
} from "@repo/chat-core/message-actions";
import { setChannelLocked } from "@repo/chat-core/density";
import { typingLabel } from "@repo/chat-core/typing-label";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import type { ChatMessage } from "@repo/chat-core/types";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { canFlagMessage } from "@repo/chat-core/flags";
import { useQueryClient } from "@tanstack/react-query";
import {
  CHANNEL_LIST_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
  otherMemberId,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  resolveAuthorName,
  useActiveChapterId,
  useAuthorAvatars,
  forgetChannel,
  isChannelGone,
  isChannelGoneError,
  useChannel,
  useChapterRoster,
  useMentionPickerSources,
  useMentionRoles,
  useChannelNotificationPreferences,
  useChannelUnreadCounts,
  useCurrentUser,
  claimViewedChannel,
  useMarkChannelRead,
  useNewMessages,
  adoptStampArrival,
  type UnreadArrival,
  newMessagesMark,
  readArrival,
  readStampArrival,
  uncountedMessage,
  type NewMessagesRow,
  useMarkMessageUnread,
  holdChannelUnread,
  releaseChannelUnread,
  useMemberDisplayNames,
  usePermissionList,
  useRosterCatchUp,
  useRequestChatUploadUrl,
  useSetChannelNotificationLevel,
  useImportantMessages,
  ASK_TURNS_ABOVE_ALL,
  placeAskTurns,
  useRefreshTaskMentionsAfterSend,
  useTaskMentionLabelFor,
  useTaskMentionsOn,
} from "@repo/hooks";
import { useSaveMessage } from "@/lib/chat/save-message";
import { useRemindMessage } from "@/lib/chat/message-reminder";
import {
  ASK_COPY,
  CHAT_CATCH_UP_COPY,
  CHAT_CATCH_UP_OFFER_AT,
  askMentionQuestion,
  can,
  chatCatchUpOfferLine,
  draftWithMention,
  mentionPickLabel,
  readChannelAsk,
  spacedMentionNames,
  type AskAccess,
  type ChatCatchUpPoint,
  type ChatMessageFlag,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import {
  AskTurnsUnder,
  useAskTurnsPlacement,
  useChannelAsk,
} from "@/components/ask/ask-in-channel";
import { ChatBackground } from "@/components/chat/chat-background";
import { BlockListNotice } from "@/components/chat/block-list-notice";
import { ImportantStrip } from "@/components/chat/important-strip";
import { WelcomeCard } from "@/components/onboarding/welcome-card";
import { CatchUpStrip, useCatchUp } from "@/components/chat/catch-up";
import { useAiSurfaces } from "@/lib/ai/availability";
import { NewMessagesPill } from "@/components/chat/new-messages-pill";
import { FloatingDay, ThreadTopFloat } from "@/components/chat/floating-day";
import { ChatComposer } from "@/components/chat/chat-composer";
import { useComposerPlus } from "@/components/chat/use-composer-plus";
import { useScheduleSend } from "@/components/chat/use-schedule-send";
import { scheduleRefusal } from "@/lib/chat/schedule-send";
import {
  ImageViewer,
  ImageViewerContext,
  useImageViewer,
} from "@/components/chat/image-viewer";
import {
  FormFillContext,
  FormFillPage,
  useFormFillHost,
} from "@/components/chat/form-fill-page";
import { JumpToLatestButton } from "@/components/chat/jump-to-latest-button";
import {
  MessageActionsSheet,
  type MessageActionsSheetHandle,
  type MessageActionsTarget,
} from "@/components/chat/message-actions-sheet";
import { groupReactions } from "@/components/chat/message-item";
import {
  NotificationLevelControl,
  NotificationLevelMenu,
  selectChannelNotificationLevel,
  selectLevelSource,
  useNotificationLevelMenu,
} from "@/components/chat/notification-level-control";
import { ThreadHistoryEdge } from "@/components/chat/thread-history-edge";
import { ThreadMessageRow } from "@/components/chat/thread-message-row";
import { MessageThreadScreen } from "@/components/chat/message-thread-screen";
import { useChatTimeoutHere } from "@/lib/chat/use-chat-timeout-here";
import { messageLinkUrl } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  LINKS_TITLE,
  MessageListSheet,
  PINNED_TITLE,
  SAVED_TITLE,
  type ListedMessage,
  type MessageListKind,
} from "@/components/chat/message-list-sheet";
import { useChannelLinkSheet } from "@/components/chat/use-channel-link-sheet";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { ThreadSkeleton } from "@/components/chat/thread-skeleton";
import { threadLayout } from "@/lib/chat/thread-layout";
import { useFloatingDay } from "@/lib/chat/floating-day";
import { ErrorState } from "@/components/state-block";
import { BackGlyph, CloseGlyph } from "@/components/control-glyphs";
import { IconButton } from "@/components/icon-button";
import {
  CHAT_PHOTO_LIMIT,
  pickChatPhotos,
  recoverChatPhotos,
  takeChatPhotoFor,
  uploadChatPhoto,
  type ChatPhotoPickResult,
  type ChatPhotoTakeResult,
} from "@/lib/chat/attachment-upload";
import { offerCameraSettings } from "@/lib/camera-settings";
import {
  confirmUnblockMember,
  useBlockActions,
} from "@/lib/chat/block-actions";
import {
  canChangeMessagePin,
  copyableText,
  messageActionsFor,
  departedIn,
  noDepartedMembers,
  rosterMembership,
  withDeparted,
  type DepartedMembers,
} from "@repo/chat-core/message-actions";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import { useMaskedRefresh } from "@/lib/chat/masked-refresh";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { useThreadUnread } from "@/lib/chat/use-thread-unread";
import {
  rememberRecentChannel,
  useKeepLastChannel,
} from "@/lib/chat/last-channel";
import { useThreadPlace } from "@/lib/chat/swipe-to-last";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import {
  postRefusalHint,
  selectPostCapability,
  isDirectChannel,
  THREAD_HEADER_FALLBACK,
  threadChannel,
  threadTitleFor,
} from "@/lib/chat/channel-list";
import { ChannelStart } from "@/components/chat/channel-start";
import { useChannelHeaderMenu } from "@/components/chat/channel-actions-menu";
import { CHANNEL_OPTIONS_HINT } from "@/lib/chat/thread-header";
import {
  ChannelMemberSheet,
  ChannelMembersButton,
} from "@/components/chat/channel-member-sheet";
import { confirmClosePoll } from "@/lib/chat/confirm-close-poll";
import { confirmCloseCard } from "@/lib/chat/confirm-close-card";
import { confirmDeleteMessage } from "@/lib/chat/confirm-delete-message";
import { useComposerStaging } from "@/lib/chat/use-composer-staging";
import {
  FOLLOW_ARRIVALS_WITHIN,
  useJumpToLatest,
  type LatestRow,
} from "@/lib/chat/use-jump-to-latest";
import { useJumpToMessage } from "@/lib/chat/use-jump-to-message";
import {
  JUMP_MISS_COPY,
  useJumpToImportant,
  type JumpMissReason,
} from "@/lib/chat/use-jump-to-important";
import { useFocusOnOpen } from "@/lib/chat/use-focus-on-open";

/** A jump the member asked for by name couldn't reach its message (#3723). */
function alertJumpMiss(reason: JumpMissReason) {
  Alert.alert("Couldn't open that message", JUMP_MISS_COPY[reason]);
}
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import {
  MessageMenuCell,
  MessageMenuFocusProvider,
  MessageMenuRoom,
  useMessageMenuRoom,
  type MessageMenuReveal,
} from "@/lib/chat/message-menu-room";
import { useConnection } from "@/lib/connection/use-connection";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { selectionHaptic } from "@/lib/haptics";
import { SeeReactionsContext } from "@/lib/chat/see-reactions";
import { useReactorsSheet } from "@/components/chat/reactors-sheet";
import { errorCopy } from "@repo/hooks/error-copy";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useChapterBranding } from "@/lib/chapter-branding";
import { ScreenReady } from "@/lib/sentry/screen-ready";

/** One object for the list's life: the native prop is diffed by identity. */
const MAINTAIN_POSITION = {
  minIndexForVisible: 0,
  // `useJumpToLatest` watches the same line: past it an arrival is unseen.
  autoscrollToTopThreshold: FOLLOW_ARRIVALS_WITHIN,
} as const;

/**
 * The typing line's line height. A caption has none of its own, so this gives
 * the caption and the blank that holds its place one line box. The slot takes
 * its height from that Text, not from this number: React Native scales a
 * Text's fontSize and lineHeight with the system text size (Dynamic Type,
 * Android font scale), and a fixed slot height would not, so a large-text
 * caption spilled onto the composer (iOS) or was cut off (Android).
 */
const TYPING_LINE_HEIGHT = 16;

/** Holds the typing line's place when nobody types: a line box, no glyphs. */
const TYPING_LINE_BLANK = "\u00a0";

/**
 * s05 — Chat thread.
 *
 * **This screen deliberately does not use `ScreenShell`.** The shell wraps its
 * children in a `ScrollView` (`components/screen-shell.tsx`), and a
 * `FlatList` nested in a `ScrollView` loses windowing entirely — every message
 * ever loaded would mount at once, which is precisely the thing a thread cannot
 * afford. `app/(auth)/chapter-picker.tsx` is the existing precedent for opting
 * out. The shell is frozen, so this is a hand-rolled `SafeAreaView` instead of a
 * shell change.
 *
 * The list is **inverted**: `selectMessages` returns ascending order, so the
 * data is reversed once and `inverted` pins the newest message to the bottom
 * without a scroll-to-end effect racing every insert.
 *
 * Keyboard: `KeyboardAvoidingArea` from `lib/keyboard.tsx`, which picks the
 * avoiding view per platform and keyboard path. On Android the window does not
 * resize for the keyboard while the app-wide `KeyboardProvider` is active, so
 * the composer has to be moved up from here (#3346), by the keyboard's height
 * less the bottom inset (`atScreenBottom`, #4010), and a screen must never
 * import the native package directly (ESLint `no-restricted-imports`).
 */
export default function ChatThreadRoute() {
  const params = useLocalSearchParams<{
    channelId?: string | string[];
    threadRootId?: string | string[];
    focusMessageId?: string | string[];
    catchUp?: string | string[];
  }>();
  const channelId = firstParam(params.channelId);
  const threadRootId = firstParam(params.threadRootId);
  const focusMessageId = firstParam(params.focusMessageId);
  // A message thread (#3785) is this route pushed again with its root, so
  // the frozen stack layout needs no new route and the back gesture returns
  // to the channel under it (`MessageThreadScreen`).
  if (channelId && threadRootId) {
    return (
      <MessageThreadScreen
        channelId={channelId}
        rootId={threadRootId}
        // A reply a summary's line rests on (#3946): the thread opens on it.
        focusMessageId={focusMessageId}
      />
    );
  }
  return <ChannelThreadScreen />;
}

function ChannelThreadScreen() {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens);
  const router = useRouter();
  const below = useScreenBelow();

  // Params arrive as `string | string[]`; a repeated query key would otherwise
  // silently produce an array where a channel id is expected.
  const params = useLocalSearchParams<{
    channelId?: string | string[];
    landing?: string | string[];
    resume?: string | string[];
    focusMessageId?: string | string[];
    catchUp?: string | string[];
  }>();
  const channelId = useMemo(() => {
    const raw = params.channelId;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === "string" && value.length > 0 ? value : null;
  }, [params.channelId]);
  // `landing` opens the launch jump with no slide (`app/(app)/_layout.tsx`).
  // Dropped once it has, so going back slides as from any other channel.
  const landing = params.landing !== undefined;
  useEffect(() => {
    if (landing) router.setParams({ landing: undefined });
  }, [landing, router]);
  // `resume` brings the channel back where the member left it: the swipe
  // left on the Chats list (#6641, `lib/chat/swipe-to-last.ts`). Read once,
  // by `useThreadPlace` below, then dropped.
  const resume = params.resume !== undefined;
  useEffect(() => {
    if (resume) router.setParams({ resume: undefined });
  }, [resume, router]);

  // Channel-level metadata (#704) — mobile had no read-only/post gating of any
  // kind before this, unlike web's `chat-shell.tsx`. `can_post` already folds
  // in `is_read_only` for posting; `postRefusalHint` picks which disabled hint
  // applies (an archived Group DM or read-only-without-permission, the cases
  // `spec/ui/design-system/writing.md` § Chat documents). Reply follows `can_post` alone (`channelAllowsReplies`): a
  // quote reply is a post (#3722). `selectPostCapability` parses the payload defensively
  // the same way `selectChannels` does — `GET /v1/channels/{id}` infers as
  // `never` in the generated SDK.
  // Not read again on each return to the app while it shows the channel is
  // gone (#5936): it would only answer 404 again.
  const channelQuery = useChannel(channelId ?? "", {
    refetchOnWindowFocus: !(channelId && isChannelGone(channelId)),
  });
  const postCapability = useMemo(
    () => selectPostCapability(channelQuery.data),
    [channelQuery.data],
  );
  const { isReadOnly: channelIsReadOnly, canPost: channelCanPost } =
    postCapability;
  // Always formal (#3787): a thread opened from a push or a link may arrive
  // before chat home has read the list, so the channel's own read keeps its
  // lock current too. Only when that read is newer than the list chat home
  // copied the locks from: a single-channel read served from cache can be
  // older, and would otherwise undo a lock the list just brought in.
  const lockQueryClient = useQueryClient();
  const channelReadAt = channelQuery.dataUpdatedAt;
  useEffect(() => {
    const data: unknown = channelQuery.data;
    if (!channelId || !data || typeof data !== "object") return;
    const listReadAt =
      lockQueryClient.getQueryState(CHANNEL_LIST_KEY)?.dataUpdatedAt ?? 0;
    if (channelReadAt <= listReadAt) return;
    setChannelLocked(
      channelId,
      (data as { display_locked?: unknown }).display_locked === true,
    );
  }, [channelId, channelQuery.data, channelReadAt, lockQueryClient]);

  const {
    messages,
    isLoading,
    loadError,
    reload,
    isReloading,
    hasOlder,
    isLoadingOlder,
    olderError,
    loadOlder,
    viewerId,
    canSend,
    send,
    sendInFlight,
    sendPoll,
    sendFindTime,
    sendGif,
    postTask,
    linkTask,
    trackEventCard,
    edit,
    remove,
    removePreview,
    closePoll,
    closeCard,
    scheduleFindTime,
    flag,
    setPinned,
    react,
    unreact,
    act,
    photos,
    addPhotos,
    removePhoto,
    retryPhoto,
    draft,
    setDraft,
    draftPicks,
    setDraftPicks,
    restoreDraftFor,
    sendError,
    reactionError,
    clearReactionError,
    actionError,
    clearActionError,
    typingUsers,
    emitTyping,
    connection,
    unavailable: refused,
    retry,
    discard,
  } = useChatChannel(channelId);
  /*
    The channel is gone (#5936): Realtime refused it (#5765), or its own read
    answered 404 (deleted, here or by someone else) or 403 (the member's
    access went), which comes first when the thread opens on such a channel. The
    thread shows the same "no longer available" block either way, and sends
    nothing more for it: no read stamp, no important-strip read.
  */
  const channelGone =
    channelId !== null && isChannelGoneError(channelQuery.error);
  const unavailable = refused || channelGone;

  // What's new in the threads the viewer follows here, for each card (#4297).
  const threadUnread = useThreadUnread(channelId, messages);

  // `viewerId` is `null` both while `/v1/users/me` is in flight and after it
  // failed, and a row can't be drawn in either case (#2250): a row says whose
  // it is ("You" in the accent), and a null viewer reads every message as
  // someone else's. The query's own status tells the two apart, as on tasks.tsx.
  const viewerQuery = useCurrentUser();

  // One cached roster fetch per chapter names every author in the thread.
  // Resolving by `sender_id` is what makes it work for a message that arrived
  // over the live `postgres_changes` echo as well as one from the REST page — a
  // join on the message payload could only ever have covered the latter.
  const roster = useMemberDisplayNames();
  const {
    nameFor,
    typistLabelFor,
    roleColorFor,
    avatarFor: memberAvatarFor,
    avatarTintFor,
    refetch: refetchRoster,
    rosterLoading,
  } = roster;

  // `#name` for a channel, the other member for a DM (#2775).
  // The cached list is read, not subscribed to: the fallback must not start
  // a list fetch of its own from inside a thread.
  const queryClient = useQueryClient();
  // The open channel's row: the header title, its description, and the
  // channel start (`components/chat/channel-start.tsx`) all read it.
  // `isFetching` is a dependency although the resolver doesn't take it: the
  // list cache is read, not subscribed to, so a read settling is the cue to
  // look at a list that filled in meanwhile.
  const openChannel = useMemo(
    () =>
      threadChannel({
        row: channelQuery.data,
        list: queryClient.getQueryData(CHANNEL_LIST_KEY),
        channelId,
        viewerId,
        names: roster.byId,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
    [
      channelQuery.data,
      channelQuery.isFetching,
      queryClient,
      channelId,
      viewerId,
      roster.byId,
    ],
  );
  const headerTitle = threadTitleFor(openChannel, channelQuery.isFetching);
  // Delete on someone else's message (#2775), and the doors to the channel's
  // settings below. The server resolves the permission in the message's own
  // chapter; this only decides whether the row is likely to succeed, as
  // web's `canManageChannel` does.
  const permissionList = usePermissionList();
  const canManageChannel = can("channels:manage", permissionList);
  // The channel's settings (#6031), for a viewer who can manage channels and
  // a chapter channel (a DM has none): the header's channel name opens them,
  // as Slack, Discord and WhatsApp open a conversation's details from its
  // name, and so does the channel start's Edit channel, as on web.
  const settingsChannelId =
    canManageChannel && openChannel && isSettingsChannel(openChannel.channel)
      ? openChannel.channel.id
      : null;
  const openChannelSettings = useCallback(
    (options: { focusDescription?: boolean } = {}) => {
      if (!settingsChannelId) return;
      Keyboard.dismiss();
      router.push(
        channelSettingsRoute(
          settingsChannelId,
          options.focusDescription ? { focus: "description" } : {},
        ),
      );
    },
    [router, settingsChannelId],
  );
  const channelStart = useMemo(
    () =>
      openChannel ? (
        <ChannelStart
          type={openChannel.channel.type}
          channelName={openChannel.channel.name}
          displayName={openChannel.name}
          description={openChannel.channel.description}
          photoUrl={(() => {
            const memberId = otherMemberId(openChannel.channel, viewerId);
            return memberId ? memberAvatarFor(memberId) : null;
          })()}
          photoTint={(() => {
            const memberId = otherMemberId(openChannel.channel, viewerId);
            return memberId ? avatarTintFor(memberId) : null;
          })()}
          onEdit={settingsChannelId ? openChannelSettings : undefined}
        />
      ) : undefined,
    [
      openChannel,
      viewerId,
      memberAvatarFor,
      avatarTintFor,
      settingsChannelId,
      openChannelSettings,
    ],
  );
  const headerDescription =
    openChannel && !isDirectChannel(openChannel.channel)
      ? openChannel.channel.description
      : undefined;
  // `Message #general`, `Message Casey`, as s05 draws it. Plain `Message`
  // while the title is still blank or fell back, rather than `Message Thread`.
  const composerPlaceholder =
    headerTitle && headerTitle !== THREAD_HEADER_FALLBACK
      ? `Message ${headerTitle}`
      : "Message";

  // Chat timeouts (#6006): the composer's hint while the viewer is timed out
  // here, and Time out on a sender's long-press.
  const timeoutHere = useChatTimeoutHere(openChannel?.channel ?? null);
  const timedOutHint = timeoutHere.hint;
  const timeOutTargetFor = timeoutHere.targetFor;
  const muteTargetFor = timeoutHere.muteTargetFor;
  const canPostNow = channelCanPost && !timedOutHint;
  const canReplyHere = channelAllowsReplies({
    can_post: channelCanPost,
    is_read_only: channelIsReadOnly,
  });
  // Message threads (#3785): channels and group DMs, read-only ones included
  // (the pending-Paul override in `spec/behavior/chat/README.md` § Message
  // threads); never a 1:1 DM or the audit log. A thread is this route pushed
  // again with its root (`ChatThreadRoute`).
  const canThreadHere =
    !!openChannel &&
    channelAllowsThreads({
      type: openChannel.channel.type,
      is_audit_log: postCapability.isAuditLog,
    });
  const openThreadFor = useCallback(
    (rootId: string, focusMessageId?: string) => {
      if (!channelId) return;
      Keyboard.dismiss();
      router.push({
        pathname: "/chat-thread",
        params: focusMessageId
          ? { channelId, threadRootId: rootId, focusMessageId }
          : { channelId, threadRootId: rootId },
      });
    },
    [channelId, router],
  );
  const openThread = useCallback(
    (message: ChatMessage) => openThreadFor(message.id),
    [openThreadFor],
  );

  // Members a block attempt proved are not in this chapter (`DepartedMembers`).
  const chapterId = useActiveChapterId();
  const [departed, setDeparted] = useState<DepartedMembers>(() =>
    noDepartedMembers(chapterId),
  );
  const departedIds = departedIn(departed, chapterId);
  const markDeparted = useCallback(
    (userId: string) => {
      setDeparted((previous) => withDeparted(previous, chapterId, userId));
    },
    [chapterId],
  );

  // Whether a sender is a member: listed by the roster, known departed, or
  // unknown (`rosterMembership`). Only "known departed" withholds Block.
  const isMember = useMemo(
    () =>
      rosterMembership(
        {
          byId: roster.byId,
          isPending: roster.isPending,
          isError: roster.isError,
        },
        departedIds,
      ),
    [roster.byId, roster.isPending, roster.isError, departedIds],
  );

  // Opening a channel stamps the read cursor to server `now()`; there is no
  // mark-read-to-a-message API. It zeroes this channel's row of the unread
  // counts the s04 badges draw from (`useMarkChannelRead`, #7465).
  //
  // This is a **focus** effect, not a mount effect, and it stamps on the way out
  // as well as the way in. Both halves are load-bearing:
  //
  //  - The thread stays mounted under a screen pushed over it (an event opened
  //    from a card) and while the app is in the background. A mount effect
  //    would not re-run when the member comes back to it, and a badge read
  //    meanwhile would stay stuck.
  //  - Messages arriving over realtime while the thread is open are read as they
  //    land, but the cursor was stamped before them. While the thread is focused
  //    and the app active, the activity handler bound app-wide re-stamps it once
  //    per burst (#3698, `useChatActivityHandler`, for the channel claimed
  //    below), so chat home's badge and the app badge never count what the
  //    member is reading. Stamping again on blur covers whatever that missed.
  //    Focus, not mount: this screen stays mounted under one pushed over it.
  const requestUploadUrl = useRequestChatUploadUrl();

  //
  // Mark unread (#3723) holds both stamps for the rest of the visit
  // (`unreadHeldFor`): it drops the claim so the activity handler stops
  // re-stamping, and the blur skips its stamp, or leaving would read the
  // channel straight back. The next focus clears the hold, so opening the
  // channel again reads it, as on Discord.
  //
  // The opening stamp waits for the channel's own read to settle (#5936), so a
  // thread opened on a channel that no longer exists stamps nothing: its read
  // answers 404 first. Any other failure still stamps, as before. A detail
  // cached from a visit inside the last minute is taken as it is, so a
  // channel deleted elsewhere since can still get one stamp, which answers
  // 404. The stamp on the way out asks again at that moment, since the
  // channel may have gone while it was open (`isChannelGone`).
  const markRead = useMarkChannelRead();
  const markReadMutate = markRead.mutate;
  const markReadAsync = markRead.mutateAsync;
  const unreadHeldFor = useRef<string | null>(null);
  // The first stamp of a channel's visit asks what it replaced (#6081), so a
  // thread opened without fresh counts (launched or resumed from a push) can
  // still draw its "New messages" line. Coming back from a screen pushed over
  // it is the same visit, and its stamp doesn't ask.
  const stampAskedFor = useRef<string | null>(null);
  const [stampAnswer, setStampAnswer] = useState<{
    channelId: string;
    counted: UnreadArrival | null;
  } | null>(null);
  const releaseViewedRef = useRef<(() => void) | null>(null);
  const channelSettled =
    (channelQuery.data !== undefined || channelQuery.isError) && !unavailable;
  useFocusEffect(
    useCallback(() => {
      if (!channelId || !channelSettled) return;
      unreadHeldFor.current = null;
      releaseChannelUnread(channelId);
      if (stampAskedFor.current === channelId) {
        markReadMutate(channelId);
      } else {
        stampAskedFor.current = channelId;
        // An earlier visit's answer says nothing about this one.
        setStampAnswer(null);
        markReadAsync({ id: channelId, previous: true })
          .then((answer) => {
            // No answer (an older API, a channel gone) changes nothing.
            const counted = readStampArrival(answer, channelId);
            if (counted) setStampAnswer({ channelId, counted });
          })
          // A failed stamp is the mutation's to report (and retry, once).
          .catch(() => undefined);
      }
      const releaseViewed = claimViewedChannel(channelId);
      releaseViewedRef.current = releaseViewed;
      return () => {
        releaseViewed();
        releaseViewedRef.current = null;
        if (unreadHeldFor.current !== channelId && !isChannelGone(channelId)) {
          markReadMutate(channelId);
        }
      };
    }, [channelId, channelSettled, markReadMutate, markReadAsync]),
  );
  // Gone: its reads stop and the channel list is read again around them, so
  // chat home drops the row (#5936). Once per channel.
  useEffect(() => {
    if (channelId && channelGone) forgetChannel(queryClient, channelId);
  }, [channelId, channelGone, queryClient]);
  // The channel the next launch opens (`lib/chat/last-channel.ts`). On focus,
  // like the read mark, for the read mark's reason.
  useKeepLastChannel(viewerId, channelId);
  // A channel opened is a recently opened one, for Search (#6053). Once the
  // channel is known, since a direct message is never listed there.
  const openIsChannel = !!openChannel && !isDirectChannel(openChannel.channel);
  useFocusEffect(
    useCallback(() => {
      if (channelId && viewerId && openIsChannel) {
        rememberRecentChannel(viewerId, chapterId, channelId);
      }
    }, [channelId, viewerId, chapterId, openIsChannel]),
  );

  /**
   * Pick photos, or take one with the camera (#6464), and stage them. The
   * tray shows each one the moment the picker or camera closes; its upload
   * runs in the background (`addPhotos` in `use-chat-channel.ts`), so nothing
   * here waits on the network.
   *
   * `isPicking` covers the system photo sheet and the camera, so the attach
   * control cannot open a second one on top of the first. A refused pick (photo
   * access) lands in `attachError`, which feeds the composer hint: there is no
   * toast on this platform, so a swallowed error would be invisible.
   */
  const [isPicking, setIsPicking] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  // Why a question for Frapp was not asked (#4713), and what was so when it
  // was said (`cause`): the line stands until the draft changes, or until
  // what it is about does (the photos came off, the first answer finished).
  const [askRefused, setAskRefused] = useState<{
    reason: string;
    cause: string;
  } | null>(null);
  /**
   * Re-entry guard, a ref beside the state: two taps landing in one tick both
   * read the pre-commit state and both open a picker, and on Android the
   * second `launchImageLibraryAsync` rejects.
   */
  const pickingRef = useRef(false);
  /**
   * The channel this screen is currently showing. `channelId` changes in
   * place (a navigation that hands this screen new params doesn't remount it),
   * so a pick finishing after a switch must not stage into the new channel:
   * its uploads are minted under the old one, and `validateAttachmentInputs`
   * re-checks the path prefix server-side.
   */
  const attachChannelRef = useRef(channelId);
  useEffect(() => {
    attachChannelRef.current = channelId;
  }, [channelId]);

  const [attachResetChannelId, setAttachResetChannelId] = useState(channelId);
  if (attachResetChannelId !== channelId) {
    setAttachResetChannelId(channelId);
    if (attachError !== null) setAttachError(null);
    if (isPicking) setIsPicking(false);
  }

  const photoRoom = CHAT_PHOTO_LIMIT - photos.length;
  const stagePhotos = useCallback(
    (pick: () => Promise<ChatPhotoPickResult | ChatPhotoTakeResult>) => {
      if (pickingRef.current || !channelId || photoRoom < 1) return;
      pickingRef.current = true;
      const forChannelId = channelId;
      setAttachError(null);
      setIsPicking(true);
      void (async () => {
        try {
          const result = await pick();
          if (attachChannelRef.current !== forChannelId) return;
          if (result.status === "picked") {
            addPhotos(
              result.photos.map((photo) => ({
                previewUri: photo.previewUri,
                width: photo.width,
                height: photo.height,
                upload: () =>
                  uploadChatPhoto(
                    forChannelId,
                    photo,
                    requestUploadUrl.mutateAsync,
                  ),
              })),
            );
          } else if (result.status === "refused") {
            setAttachError(result.reason);
          } else if (result.status === "blocked") {
            offerCameraSettings(result.reason);
          }
        } finally {
          pickingRef.current = false;
          if (attachChannelRef.current === forChannelId) setIsPicking(false);
        }
      })();
    },
    [addPhotos, channelId, photoRoom, requestUploadUrl.mutateAsync],
  );
  const handleAttach = useCallback(
    () => stagePhotos(() => pickChatPhotos(photoRoom)),
    [stagePhotos, photoRoom],
  );
  const handleCamera = useCallback(() => {
    if (!channelId) return;
    stagePhotos(() => takeChatPhotoFor(channelId));
  }, [stagePhotos, channelId]);
  // A shot Android stranded by closing Frapp behind chat's camera comes back
  // to the tray of the channel it was taken for, unsent, once that channel
  // can take a photo again (`recoverChatPhotos` takes only its own channel's
  // shot, never another picker's). The ref keeps this effect on the channel
  // and its post gate, so a tray change can't cancel it mid-ask.
  const stagePhotosRef = useRef(stagePhotos);
  useEffect(() => {
    stagePhotosRef.current = stagePhotos;
  }, [stagePhotos]);
  const canTakePhotoHere = canPostNow && !postCapability.isAuditLog;
  useEffect(() => {
    if (!channelId || !canTakePhotoHere) return;
    void recoverChatPhotos(channelId).then((recovered) => {
      if (!recovered) return;
      stagePhotosRef.current(async () => ({
        status: "picked",
        photos: recovered,
      }));
    });
  }, [channelId, canTakePhotoHere]);

  // Whether a draft is a question for Frapp (#4713), set further down once
  // the roster it is read against is known; `false` for a member without Ask.
  const namesFrappRef = useRef<(text: string) => boolean>(() => false);
  const handleChangeText = useCallback(
    (next: string) => {
      setDraft(next);
      // A refusal to ask said what to change; the member is changing it.
      setAskRefused(null);
      // The manager throttles to one broadcast per 3s, so this can ride every
      // keystroke without flooding the channel. An emptied box (the clear
      // after a send, the last character erased) is nobody typing, and
      // neither is a question for Frapp, which nobody else will see arrive.
      if (next.trim().length > 0 && !namesFrappRef.current(next)) emitTyping();
    },
    [setDraft, emitTyping],
  );

  // The viewer's block list, applied on top of the server's mask (#2257,
  // #2315). The server masks what it serves, but a row that arrived over the
  // live echo was never evaluated, so the thread decides per row from
  // provenance, this list and this session's clearances — see
  // `lib/chat/use-thread-block-list.ts`. Held rows are not rendered;
  // `BlockListNotice` says so.
  const { blockList, blockState, thread } = useThreadBlockList(
    messages,
    viewerId,
  );
  // A blocked member's `typing` broadcast still arrives; in a DM the indicator
  // would say they are writing to the viewer (#2496).
  const shownTypingUsers = visibleTypingUsers(
    typingUsers,
    blockState,
    viewerId,
  );
  // Who, by name, as Discord says it and the thread line already does.
  const typingLine = typingLabel(shownTypingUsers, typistLabelFor);
  // Someone who joined after the roster loaded, typing or posting here, is
  // named a moment later rather than left as `Member 2f4a1c` (#4493).
  useRosterCatchUp(typingUsers, messages);

  // Inverted list wants newest first; the cache hands back oldest first.
  const inverted = useMemo(() => [...thread.rows].reverse(), [thread.rows]);
  // Where each run and each day starts (components.md §11 § Grouping), worked
  // out oldest first; `threadLayout` says why.
  const layout = useMemo(() => threadLayout(thread.rows), [thread.rows]);

  /*
    `@Frapp` from this channel's composer (#4713): the question is asked, not
    sent, and its answer is drawn here for this member alone, under the
    message that was newest when it was asked
    (`components/ask/ask-in-channel.tsx`). Null for a member without Ask,
    whose `@Frapp` is ordinary text.
  */
  const channelAsk = useChannelAsk(channelId);
  const askAccessRead = useAiSurfaces().askAccess;
  const askTurns = channelAsk?.turns;
  const askTurnsByRow = useMemo(
    () =>
      placeAskTurns(
        thread.rows.map((row) => ({
          key: row.message.client_message_id,
          at: row.message.created_at,
        })),
        askTurns ?? [],
      ),
    [thread.rows, askTurns],
  );
  // Where those turns sit among the rows, for `AskTurnsUnder` to read.
  const askPlacement = useAskTurnsPlacement(
    askTurnsByRow,
    channelAsk?.renderTurn,
  );

  // A reply quote's tap scrolls to its parent (`lib/chat/use-jump-to-message.ts`).
  const {
    listRef,
    jumpToMessage,
    onScrollToIndexFailed: handleScrollToIndexFailed,
  } = useJumpToMessage<FlatList<ThreadRow>>(inverted, channelId);
  // A jump the member asked for (a reply quote, the important strip, the
  // long-press menu keeping its message in view) is them moving the list, so
  // the open's hold on the "New messages" line must not undo it. `unread` is
  // set up further down, so it is reached through a ref.
  const unreadMemberMoved = useRef<() => void>(() => {});
  const memberJumpToMessage = useCallback(
    (...args: Parameters<typeof jumpToMessage>) => {
      unreadMemberMoved.current();
      return jumpToMessage(...args);
    },
    [jumpToMessage],
  );
  // Where the member left this channel, brought back by the swipe on the
  // Chats list (`resume`, #6641): the message at the top of the screen.
  const placeRowIds = useMemo(
    () => inverted.map((row) => row.message.id),
    [inverted],
  );
  const placeAtTop = useCallback(
    (messageId: string) =>
      jumpToMessage(messageId, { viewPosition: 1, animated: false }),
    [jumpToMessage],
  );
  const place = useThreadPlace({
    channelId,
    resume,
    rowIds: placeRowIds,
    jumpTo: placeAtTop,
  });
  const placeViewableRef = useRef(place.onViewable);
  useEffect(() => {
    placeViewableRef.current = place.onViewable;
  }, [place.onViewable]);
  // The long-press menu takes the keyboard's place (#5479): the thread leaves
  // it room under the composer and keeps the pressed message in view above
  // it, at the bottom of what's left.
  const revealForMenu = useCallback(
    (messageId: string, how: MessageMenuReveal) =>
      memberJumpToMessage(
        messageId,
        how.edge === "top"
          ? { viewPosition: 1 }
          : { viewPosition: 0, viewOffset: -how.below },
      ),
    [memberJumpToMessage],
  );
  const {
    sheetHeight: menuHeight,
    room: menuRoomHeight,
    shown: menuShown,
    listRef: menuListRef,
    focus: menuFocus,
    onMenuOpenChange,
  } = useMessageMenuRoom(revealForMenu);
  // The "1 important message" strip (#4186): the server decides what counts
  // and what was seen. Show jumps to the oldest unseen one, paging older
  // history for it when it isn't loaded; rows scrolled onto the screen count
  // as seen.
  // Rows count only while this screen is in front: not under a pushed thread
  // or another screen, and not with the app in the background, where
  // Realtime can still deliver a flag.
  const importantFocused = useIsFocused();
  const importantFocusedRef = useRef(importantFocused);
  useEffect(() => {
    importantFocusedRef.current = importantFocused;
  }, [importantFocused]);
  const important = useImportantMessages(
    unavailable ? null : channelId,
    messages,
    {
      isOnScreen: () =>
        importantFocusedRef.current && AppState.currentState === "active",
    },
  );
  const { next: nextImportant, markSeen: markImportantSeen } = important;
  // Loaded messages the conversation leaves out as deleted: a jump to one
  // (a Saved row, a push, a catch-up point) says so instead of paging.
  const deletedIds = useMemo(
    () =>
      new Set(
        messages
          .filter((message) => !drawnInConversation(message))
          .map((message) => message.id),
      ),
    [messages],
  );
  const { jumpToImportant } = useJumpToImportant({
    rows: inverted,
    deletedIds,
    resetKey: channelId,
    hasOlder,
    isLoadingOlder,
    olderError,
    loadOlder,
    jumpToMessage: memberJumpToMessage,
  });
  const showImportant = useCallback(() => {
    if (!nextImportant) return;
    markImportantSeen([nextImportant.id]);
    jumpToImportant(nextImportant.id);
  }, [nextImportant, markImportantSeen, jumpToImportant]);
  // A row elsewhere that names one message opens the channel on it:
  // Activity's sign-up and form rows (#3926), whose card is answered here.
  // Once per message, after the first rows are in, paging older history for
  // it as the Important strip's jump does.
  // A push about one message lands here too (#4977), often before the
  // channel's catch-up read: `useFocusOnOpen` retries once when it lands.
  useFocusOnOpen({
    focusMessageId: firstParam(params.focusMessageId) ?? null,
    rowCount: inverted.length,
    jump: jumpToImportant,
    onMiss: alertJumpMiss,
  });
  // Catch me up (#3946). Offered only where the server, the president's two
  // switches and the member's `ai:use` all allow it (`useAiSurfaces`), and
  // only on a channel a summary may read: never a DM, a group DM or the
  // audit log.
  const canCatchUpHere =
    useAiSurfaces().catchUp &&
    !!channelId &&
    !!openChannel &&
    !isDirectChannel(openChannel.channel) &&
    !postCapability.isAuditLog;
  // How many messages were new when this channel was opened, when, and where
  // the member had read to. Opening stamps it read, so the live count is gone
  // by the time a member asks; the server finds the stretch again from this
  // count and moment. The count and the cursor also draw the "New messages"
  // divider and pill (#6052), which the stamps that follow must not move.
  // Read once per channel from what Chat home already holds, never fetched
  // here: a channel opened cold (from a push) offers the last 24 hours
  // instead, and draws no divider.
  const [arrival, setArrival] = useState(() => ({
    channelId,
    counted: readArrival(
      queryClient.getQueryData(CHANNEL_UNREAD_COUNTS_KEY),
      channelId,
    ),
    at: new Date().toISOString(),
    offerDismissed: false,
  }));
  if (arrival.channelId !== channelId) {
    setArrival({
      channelId,
      counted: readArrival(
        queryClient.getQueryData(CHANNEL_UNREAD_COUNTS_KEY),
        channelId,
      ),
      at: new Date().toISOString(),
      offerDismissed: false,
    });
  }
  // The counts can land after the channel does: a cold launch opens the last
  // channel while Chat home's read is still out. Taken once, as web does;
  // never asked for from here. Observed through the shared hook, disabled,
  // so the observer carries the fetch function: TanStack console.errors on
  // every render of one without, which a development build shows as a red
  // toast (#4885).
  const liveCounted = readArrival(
    useChannelUnreadCounts({ enabled: false }).data,
    channelId,
  );
  if (
    arrival.channelId === channelId &&
    arrival.counted === null &&
    liveCounted !== null
  ) {
    setArrival({ ...arrival, counted: liveCounted });
  }
  const arrivalUnread =
    arrival.channelId === channelId ? (arrival.counted?.unread ?? null) : null;
  // The open's stamp answers what it replaced (#6081): taken when the counts
  // the thread opened on mark nothing, as they don't after a push.
  const arrivalCounted =
    arrival.channelId === channelId
      ? adoptStampArrival(
          arrival.counted,
          stampAnswer?.channelId === channelId ? stampAnswer.counted : null,
        )
      : null;
  const newMessages = useMemo(
    () => newMessagesMark(arrivalCounted),
    [arrivalCounted],
  );
  const openCatchUpPoint = useCallback(
    (point: ChatCatchUpPoint) => {
      // A reply lives in its thread, not on the timeline.
      if (point.thread_root_id) {
        openThreadFor(point.thread_root_id, point.message_id);
        return;
      }
      // May be older than the loaded window, as an Important message can be.
      jumpToImportant(point.message_id);
    },
    [openThreadFor, jumpToImportant],
  );
  const catchUp = useCatchUp({
    channelId,
    nameFor,
    onOpenPoint: openCatchUpPoint,
  });
  const startCatchUp = catchUp.start;
  const startChannelCatchUp = useCallback(() => {
    if (!channelId || !openChannel) return;
    startCatchUp({
      kind: "channel",
      channelId,
      unread: arrivalUnread
        ? {
            // Capped to what a request may name by `useChatCatchUp`.
            count: arrivalUnread,
            as_of: arrival.at,
          }
        : null,
    });
  }, [channelId, openChannel, arrivalUnread, arrival.at, startCatchUp]);
  const autoCatchUpRequested =
    (Array.isArray(params.catchUp) ? params.catchUp[0] : params.catchUp) ===
    "1";
  const autoCatchUpFiredForRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !autoCatchUpRequested ||
      !canCatchUpHere ||
      !channelId ||
      autoCatchUpFiredForRef.current === channelId
    ) {
      return;
    }
    autoCatchUpFiredForRef.current = channelId;
    startChannelCatchUp();
  }, [autoCatchUpRequested, canCatchUpHere, channelId, startChannelCatchUp]);
  const catchUpOffer =
    canCatchUpHere &&
    !catchUp.active &&
    arrival.channelId === channelId &&
    !arrival.offerDismissed &&
    (arrivalUnread ?? 0) >= CHAT_CATCH_UP_OFFER_AT
      ? chatCatchUpOfferLine(arrivalUnread ?? 0)
      : null;
  // Pinned, Saved and Links (#3723, #5779), web's channel-menu panels: one
  // tall sheet, retargeted per list, opened from the header's menu.
  const listSheetRef = useRef<BottomSheetModal>(null);
  const [listKind, setListKind] = useState<MessageListKind>("pinned");
  const openList = useCallback((kind: MessageListKind) => {
    Keyboard.dismiss();
    setListKind(kind);
    listSheetRef.current?.present();
  }, []);
  // Closed on a blur or a channel switch, for the member list's reason.
  useFocusEffect(
    useCallback(() => {
      if (!channelId) return;
      return () => listSheetRef.current?.dismiss();
    }, [channelId]),
  );
  // The channel's own menu (#6535): a tap on its name, or Display below.
  const channelMenuOpen = openIsChannel;
  // Shared with the header's level control, so a failure is said once.
  const setNotificationLevel = useSetChannelNotificationLevel();
  const channelMenu = useChannelHeaderMenu({
    channel: openIsChannel ? openChannel.channel : null,
    name: headerTitle,
    viewerId,
    onSetLevel: (id, level) =>
      setNotificationLevel.mutate({ channelId: id, level }),
  });
  const openChannelMenu = channelMenu.open;
  const headerMenuActions = useMemo(
    () => [
      ...(canCatchUpHere
        ? [{ label: CHAT_CATCH_UP_COPY.name, onPress: startChannelCatchUp }]
        : []),
      { label: PINNED_TITLE, onPress: () => openList("pinned") },
      { label: SAVED_TITLE, onPress: () => openList("saved") },
      // The sign-up links posted here (#5779), which Activity listed until
      // then. Needs a channel, as web's row does.
      ...(channelId
        ? [{ label: LINKS_TITLE, onPress: () => openList("links") }]
        : []),
      // Where web keeps it, in the channel's ⋯ (#6535).
      ...(channelMenuOpen
        ? [
            {
              label: "Display",
              onPress: () => openChannelMenu(undefined, "display"),
            },
          ]
        : []),
    ],
    [
      canCatchUpHere,
      startChannelCatchUp,
      openList,
      channelId,
      channelMenuOpen,
      openChannelMenu,
    ],
  );
  // FlatList refuses a new `onViewableItemsChanged` after mount, so the pair
  // is made once and reads the latest report through a ref when it fires.
  const reportVisibleRef = useRef(important.reportVisible);
  useEffect(() => {
    reportVisibleRef.current = important.reportVisible;
  }, [important.reportVisible]);
  // The rows on screen, for the "New messages" pill (#6052), in the thread's
  // oldest-first order: the list draws newest first, so an index is turned
  // round against the row count. Kept as the list's own indices and turned
  // round again whenever the count changes: an older page lands past the top
  // of the inverted list, which moves no row on screen and so reports
  // nothing, but shifts every oldest-first index by its size.
  const reportRangeRef = useRef<(first: number, last: number) => void>(
    () => {},
  );
  const rowCountRef = useRef(0);
  const viewableRef = useRef<{ newest: number; oldest: number } | null>(null);
  const [reportViewable] = useState(() => () => {
    const viewable = viewableRef.current;
    if (!viewable) return;
    const count = rowCountRef.current;
    reportRangeRef.current(
      count - 1 - viewable.oldest,
      count - 1 - viewable.newest,
    );
  });
  const [viewability] = useState(() => ({
    viewabilityConfig: { itemVisiblePercentThreshold: 50 },
    onViewableItemsChanged: ({
      viewableItems,
    }: {
      viewableItems: { item?: ThreadRow | null; index?: number | null }[];
    }) => {
      reportVisibleRef.current(
        viewableItems.flatMap(({ item }) =>
          item && item.visibility !== "tombstone" ? [item.message.id] : [],
        ),
      );
      const indices = viewableItems.flatMap(({ index }) =>
        typeof index === "number" ? [index] : [],
      );
      if (indices.length === 0) return;
      viewableRef.current = {
        newest: Math.min(...indices),
        oldest: Math.max(...indices),
      };
      // The swipe's place: the row at the top of the screen (the highest
      // index on the inverted list), unless the newest row is in view.
      const top = viewableItems.find(
        ({ index }) => index === viewableRef.current?.oldest,
      )?.item;
      placeViewableRef.current(
        viewableRef.current.newest === 0,
        top ? top.message.id : null,
      );
      reportViewable();
    },
  }));

  // The day of the rows at the top once their divider has scrolled away
  // (#6325), heard through pairs of its own beside the screen's.
  const floatingDayState = useFloatingDay({ layout, resetKey: channelId });
  const floatingDay = floatingDayState.label;
  const [viewabilityPairs] = useState(() => [
    viewability,
    ...floatingDayState.pairs,
  ]);

  // The way back to the newest message after reading back through history,
  // and the notice that something new landed there, judged on the rows in
  // the order the list draws them.
  const latestRows = useMemo<LatestRow[]>(
    () =>
      inverted.map(({ message, visibility }) => ({
        id: message.client_message_id,
        own:
          message._status !== "confirmed" ||
          (viewerId !== null && message.sender_id === viewerId),
        silent: visibility === "tombstone" || message.is_deleted,
      })),
    [inverted, viewerId],
  );
  const latest = useJumpToLatest({
    listRef,
    rows: latestRows,
    channelKey: channelId,
  });
  const jumpToLatest = latest.jumpToLatest;

  // Older history (#2772). The list is inverted, so its end is the top: reaching
  // it loads the next page, which is appended past the rows on screen and so
  // leaves them where they are. A failed read waits for Retry in the edge row
  // rather than re-firing on every scroll.
  const handleEndReached = useCallback(() => {
    if (!hasOlder || isLoadingOlder || olderError) return;
    void loadOlder();
  }, [hasOlder, isLoadingOlder, olderError, loadOlder]);
  const handleLoadOlder = useCallback(() => {
    void loadOlder();
  }, [loadOlder]);
  // A loaded window whose every message was deleted draws no rows, so no list
  // is there to reach its end and ask for older ones: ask here instead, page
  // by page, until a message to draw arrives or the history runs out.
  const onlyDeletedLoaded =
    thread.rows.length === 0 && thread.heldCount === 0 && messages.length > 0;
  useEffect(() => {
    if (onlyDeletedLoaded) handleEndReached();
  }, [onlyDeletedLoaded, handleEndReached]);

  // The "New messages" divider and the pill pointing to it (#6052), from what
  // the counts said as the channel opened (`arrival`), on the thread's rows
  // oldest first. A row goes to the top of the screen through the jump a
  // reply quote uses; the pill pages older history itself for a divider not
  // loaded yet.
  const newMessagesRows = useMemo<NewMessagesRow[]>(
    () =>
      thread.rows.map(({ message, visibility }) => ({
        id: message.client_message_id,
        createdAt: message.created_at,
        own:
          message._status !== "confirmed" ||
          (viewerId !== null && message.sender_id === viewerId),
        silent: visibility === "tombstone" || message.is_deleted,
        uncounted: uncountedMessage(message),
      })),
    [thread.rows, viewerId],
  );
  const threadRows = thread.rows;
  const scrollRowToTop = useCallback(
    (index: number) => {
      const row = threadRows[index];
      // `viewPosition: 1` is the top of the screen on the inverted list.
      if (row) jumpToMessage(row.message.id, { viewPosition: 1 });
    },
    [threadRows, jumpToMessage],
  );
  const markChannelRead = useCallback(() => {
    if (channelId) markReadMutate(channelId);
  }, [channelId, markReadMutate]);
  const unread = useNewMessages({
    channelKey: channelId,
    mark: newMessages,
    rows: newMessagesRows,
    // Whether the loaded window reaches the read cursor is read off every
    // loaded message: a deleted one is not drawn, so it isn't in the rows, but
    // it still proves the window reaches back that far.
    hasOlder: hasOlder && !loadedReachesCursor(messages, newMessages),
    isLoadingOlder,
    olderError,
    scrollToRow: scrollRowToTop,
    loadOlder: handleLoadOlder,
    onMarkRead: markChannelRead,
    // A push or a row about one message opens the channel on that message.
    // So does the swipe bringing the channel back at the member's place.
    holdLanding: !!firstParam(params.focusMessageId) || place.holdLanding,
  });
  const reportUnreadRange = unread.reportRange;
  useEffect(() => {
    unreadMemberMoved.current = unread.userScrolled;
  }, [unread.userScrolled]);
  const { userScrolled: unreadUserScrolled } = unread;
  const { onScrollBeginDrag: placeScrollBeginDrag } = place;
  const handleScrollBeginDrag = useCallback(() => {
    unreadUserScrolled();
    placeScrollBeginDrag();
  }, [unreadUserScrolled, placeScrollBeginDrag]);
  // A fresh list per channel (its `key`) reports afresh. Before the effect
  // below, which would otherwise turn the last channel's rows round.
  useEffect(() => {
    viewableRef.current = null;
  }, [channelId]);
  useEffect(() => {
    reportRangeRef.current = reportUnreadRange;
    rowCountRef.current = newMessagesRows.length;
    reportViewable();
  }, [reportUnreadRange, newMessagesRows.length, reportViewable]);
  const dividerKey = unread.dividerKey;
  const historyEdge = useMemo(
    () => (
      <>
        <ThreadHistoryEdge
          hasOlder={hasOlder}
          isLoadingOlder={isLoadingOlder}
          olderError={olderError}
          onLoadOlder={handleLoadOlder}
          start={channelStart}
        />
        {/* Turns asked of Frapp before the oldest loaded message (#4713). */}
        <AskTurnsUnder placement={askPlacement} rowKey={ASK_TURNS_ABOVE_ALL} />
      </>
    ),
    [
      hasOlder,
      isLoadingOlder,
      olderError,
      handleLoadOlder,
      channelStart,
      askPlacement,
    ],
  );

  // Parent lookup for reply quotes (#1727), built once per window rather
  // than scanned per row — same map web's timeline uses. Built over every
  // cached message, held and tombstoned ones included, so a reply can tell
  // "hidden by your block list" from "not loaded": `ThreadMessageRow`
  // classifies the parent and never hands a hidden one's words to the quote
  // (#2312 §1).
  const byId = useMemo(() => {
    const index = new Map<string, ChatMessage>();
    for (const message of messages) index.set(message.id, message);
    return index;
  }, [messages]);

  // Each row's avatar photo, resolved the way web's timeline does it
  // (`resolveAuthorAvatar`): a member's own profile photo from the roster, or
  // an imported author's Discord avatar, whose signed URLs one batched read
  // fetches for the distinct paths in the window. A miss draws initials.
  const importedAvatars = useAuthorAvatars(channelId ?? undefined, messages);
  const avatarFor = useCallback(
    (message: ChatMessage) =>
      resolveAuthorAvatar(message, memberAvatarFor, importedAvatars.data),
    [memberAvatarFor, importedAvatars.data],
  );

  // A new message lands at the bottom, so a member who sends from deep in
  // history is taken there on the tap to see it go: `onSending` runs once the
  // composer has decided a message goes out, before `send` is awaited, which
  // online settles only after the server answers. Waiting for that moved the
  // reader a round-trip later, wherever they had scrolled to by then, and in
  // whichever channel was on screen. Nothing runs when the send settles, so a
  // switch in between can't scroll the next channel. A send that then queues
  // nothing (the outbox write failed) has cost them a jump they asked for by
  // tapping Send, and its hint below says why nothing went. An edit, a tap
  // while an earlier send is still on its way (which `send` would refuse), and
  // an empty draft don't move them at all: an edit's message is the one they
  // were reading.
  const followSend = useCallback(
    () => jumpToLatest({ animated: false }),
    [jumpToLatest],
  );
  // The chapter's names, which the timeline's `@` chips are read against.
  // The same roster read `useMemberDisplayNames` makes (one query key), so it
  // costs no second request.
  const mentionRoster = useChapterRoster();
  // The chapter's roles, each saying whether this member may ping it (the
  // server's rule, so a pick never lands on nobody).
  const mentionRoles = useMentionRoles();
  // What the `@` list itself offers (#6783, #6765): only this channel's
  // readers, and the roles as it counts them. The chips above stay
  // chapter-wide, since a message's names are resolved chapter-wide.
  const mentionPicker = useMentionPickerSources(channelId);
  const mentionChipTargets = useMemo(
    () => ({
      members: mentionRoster.data,
      roleNames: mentionRoles.data?.map((role) => role.name),
    }),
    [mentionRoster.data, mentionRoles.data],
  );
  // A staged reply or an open edit (#2775), keyed by channel. Typing into the
  // draft still emits typing; typing into an edit does not, since nothing new
  // is on its way.
  // The sender's own task chips read again once a send counted its reminder.
  const refreshTaskMentions = useRefreshTaskMentionsAfterSend([webAppOrigin()]);
  const taskLabelFor = useTaskMentionLabelFor();
  const staging = useComposerStaging({
    channelId,
    viewerId,
    byId,
    nameFor,
    blockState,
    draft,
    setDraft: handleChangeText,
    draftPicks,
    setDraftPicks,
    hasAttachments: photos.length > 0,
    taskLabelFor,
    send,
    sendInFlight,
    edit,
    onSending: followSend,
    onSent: refreshTaskMentions,
  });
  const submitComposer = staging.submit;
  const addMentionPick = staging.addMentionPick;
  // `+` mentions a task (#6485), where the chapter has Tasks on.
  const taskMentions = useTaskMentionsOn();

  // Asking Frapp from the composer (`channelAsk`, above). Never while
  // editing: an edit saves a message that is already posted.
  const spacedNames = useMemo(
    () =>
      spacedMentionNames(
        mentionRoster.data ?? [],
        (mentionRoles.data ?? []).map((role) => role.name),
      ),
    [mentionRoster.data, mentionRoles.data],
  );
  const mayAskHere = channelAsk !== null && !staging.isEditing;
  // Three answers, not two: while it is not yet known whether this member
  // has Ask, a message naming `@Frapp` is held, not posted (`readChannelAsk`).
  const askAccess: AskAccess = staging.isEditing
    ? "no"
    : channelAsk !== null
      ? "yes"
      : askAccessRead === "unknown"
        ? "unknown"
        : "no";
  const namesFrapp = useCallback(
    (text: string) =>
      askAccess !== "no" && askMentionQuestion(text, spacedNames) !== null,
    [askAccess, spacedNames],
  );
  useEffect(() => {
    namesFrappRef.current = namesFrapp;
  }, [namesFrapp]);
  const asksFrapp = mayAskHere && namesFrapp(staging.value);
  // What the line above the composer says: who is typing, or, while the
  // draft is a question for Frapp, that only this member will see it.
  const composerLine = asksFrapp ? ASK_COPY.only_you_hint : typingLine;
  const newestRowKey = thread.rows.at(-1)?.message.client_message_id ?? null;
  const askBusy = channelAsk?.busy ?? false;
  const sendToFrapp = channelAsk?.send;
  // What a refusal was about. When any of it changes the line no longer
  // describes the composer, so it is not shown.
  const askCause = `${askAccess}:${photos.length}:${askBusy}`;
  const askNotice =
    askRefused !== null && askRefused.cause === askCause
      ? askRefused.reason
      : null;
  const replyContext =
    staging.context?.kind === "reply" ? staging.context : null;

  const handleSend = useCallback(() => {
    // Clear first: `attachError` sits ahead of `sendError` in the hint chain
    // below, and a stale photo-permission line would hide the one report that
    // a message never reached the outbox.
    setAttachError(null);
    const reading = readChannelAsk({
      text: draft,
      names: spacedNames,
      access: askAccess,
      attachments: photos.length,
      busy: askBusy,
    });
    if (reading.kind === "refused") {
      // Each refusal keeps the member's text, and says what to change.
      setAskRefused({ reason: reading.reason, cause: askCause });
      return;
    }
    if (reading.kind === "ask" && sendToFrapp) {
      setDraft("");
      setAskRefused(null);
      // A staged reply was context for a message that is not being sent.
      replyContext?.onCancel();
      sendToFrapp(reading.question, newestRowKey);
      // Its turn is drawn under the newest message: go there, as a send does.
      followSend();
      return;
    }
    submitComposer();
  }, [
    submitComposer,
    sendToFrapp,
    askAccess,
    askCause,
    draft,
    spacedNames,
    photos.length,
    askBusy,
    setDraft,
    replyContext,
    newestRowKey,
    followSend,
  ]);

  const handleDelete = useCallback(
    (messageId: string) => confirmDeleteMessage(() => remove(messageId)),
    [remove],
  );

  // Remove preview (#4806): no confirm, as Slack's and Discord's have none;
  // the card goes when the server's row lands.
  const handleRemovePreview = useCallback(
    (messageId: string) => {
      removePreview(messageId).catch((error: unknown) => {
        Alert.alert("Couldn't remove preview", errorCopy(error));
      });
    },
    [removePreview],
  );

  // The sheet's Flag row (#3921). The answer redraws the row; a refusal, a
  // lost race included, says so here.
  const handleFlag = useCallback(
    (messageId: string, next: ChatMessageFlag | null) => {
      selectionHaptic();
      flag(messageId, next).catch((error: unknown) => {
        Alert.alert(
          next ? "Couldn't flag message" : "Couldn't remove flag",
          errorCopy(error),
        );
      });
    },
    [flag],
  );

  // Pin message / Unpin message (#3723). The row reads Pinned when the
  // server's answer lands; a 51st pin is the API's 400, said in the alert.
  const handleSetPinned = useCallback(
    (messageId: string, pinned: boolean) => {
      selectionHaptic();
      setPinned(messageId, pinned).catch((error: unknown) => {
        Alert.alert(
          pinned ? "Couldn't pin message" : "Couldn't unpin message",
          errorCopy(error),
        );
      });
    },
    [setPinned],
  );
  // Save message / Remove from Saved (#3723): the viewer's own bookmark.
  const { savedIds, setSaved: handleSetSaved } = useSaveMessage();
  // "Remind me about this" (#4957): the viewer's own reminder.
  const handleRemind = useRemindMessage();
  // A Pinned or Saved row (#3723). A reply opens its thread, since it is never
  // on the timeline. Otherwise this channel's scrolls to it, paging older
  // history as the Important strip's jump does, and another channel's opens
  // on it; either way a jump that can't reach it says why.
  const openListedMessage = useCallback(
    ({ channelId: rowChannelId, messageId, threadRootId }: ListedMessage) => {
      if (threadRootId && rowChannelId === channelId) {
        openThreadFor(threadRootId, messageId);
        return;
      }
      if (rowChannelId === channelId) {
        jumpToImportant(messageId, { onMiss: alertJumpMiss });
        return;
      }
      router.push({
        pathname: "/chat-thread",
        params: threadRootId
          ? {
              channelId: rowChannelId,
              threadRootId,
              focusMessageId: messageId,
            }
          : { channelId: rowChannelId, focusMessageId: messageId },
      });
    },
    [channelId, jumpToImportant, openThreadFor, router],
  );
  // A Links row's sheet (#5779), over the list, and its Undo bar. Open in
  // chat goes where a Pinned row goes: the message the link was posted in.
  const channelLinks = useChannelLinkSheet({
    channelId: channelId ?? null,
    viewerId,
    onOpenInChat: ({ link }) =>
      openListedMessage({
        channelId: link.channel_id,
        messageId: link.message_id,
        threadRootId: link.thread_root_id,
      }),
    onLeaveList: () => listSheetRef.current?.dismiss(),
  });

  // Mark unread (#3723): hold the channel so no read stamp follows (the blur
  // one, and the activity handler's, queued ones included), move the cursor
  // back, and leave at once, as Slack's phone app does, so the screen below
  // shows the badge. The write is ordered after any stamp still pending
  // (`useMarkMessageUnread`). A failure is an alert wherever the member is by
  // then; nothing is re-claimed, since the screen has gone.
  const markUnread = useMarkMessageUnread();
  const markUnreadAsync = markUnread.mutateAsync;
  const handleMarkUnread = useCallback(
    (messageId: string) => {
      if (!channelId) return;
      selectionHaptic();
      unreadHeldFor.current = channelId;
      holdChannelUnread(channelId);
      releaseViewedRef.current?.();
      releaseViewedRef.current = null;
      markUnreadAsync(messageId).catch((error: unknown) => {
        Alert.alert("Couldn't mark unread", errorCopy(error));
      });
      if (below) below.goBack();
      else goBackTo(router, "/");
    },
    [below, channelId, markUnreadAsync, router],
  );

  // A poll card's Close poll (#3794), asked first like Delete.
  const handleClosePoll = useCallback(
    (messageId: string) => confirmClosePoll(() => closePoll(messageId)),
    [closePoll],
  );
  // A sign-up card's Close sign-ups (#3926) and a form card's Close form
  // (step 3), asked first like Close poll.
  const handleCloseCard = useCallback(
    (messageId: string, kind: ClosableCardKind) =>
      confirmCloseCard(kind, () => closeCard(messageId, kind)),
    [closeCard],
  );

  // The menu's Mention: `@Name ` at the end of the draft, the body the `@`
  // picker would have written.
  const handleMention = useCallback(
    (messageId: string) => {
      const message = byId.get(messageId);
      if (!message) return;
      const name = resolveAuthorName(message, nameFor);
      const next = name ? draftWithMention(draft, name) : null;
      if (next === null || !name) return;
      handleChangeText(next);
      // The member it names rides the send as a pick (#3835), as the
      // picker's would.
      if (message.sender_id) {
        addMentionPick({
          user_id: message.sender_id,
          label: mentionPickLabel(name),
        });
      }
    },
    [addMentionPick, byId, draft, handleChangeText, nameFor],
  );

  // A reaction chip's tap and the actions sheet's quick row, through the same
  // optimistic calls; a refusal lands in the reaction banner. Each tap ticks
  // once (`spec/ui/mobile/README.md` § Native-feel rules), here where the
  // member acted, so a rollback or a re-render never does.
  const handleReact = useCallback(
    (messageId: string, emoji: string) => {
      selectionHaptic();
      void react(messageId, emoji);
    },
    [react],
  );
  const handleUnreact = useCallback(
    (messageId: string, emoji: string) => {
      selectionHaptic();
      void unreact(messageId, emoji);
    },
    [unreact],
  );

  const { unblock, reloadMaskedCopies } = useBlockActions();
  const handleUnblock = useCallback(
    (userId: string) => {
      confirmUnblockMember({
        name: nameFor(userId),
        run: () => unblock(userId),
      });
    },
    [nameFor, unblock],
  );

  // A stale tombstone's Reload (`refreshMaskedCopies` in `@repo/chat-core/blocks`). The tombstone
  // keeps offering it while the re-read keeps failing; the alert says a tap
  // that came back empty did not just do nothing.
  const maskedRefresh = useMaskedRefresh();
  const handleReload = useCallback(
    (userId: string) => {
      void reloadMaskedCopies(userId).then((landed) => {
        if (!landed) {
          Alert.alert(MASKED_RELOAD_FAILED_TITLE, MASKED_RELOAD_FAILED_BODY);
        }
      });
    },
    [reloadMaskedCopies],
  );

  // One sheet for the thread, retargeted per long-press.
  const actionsSheetRef = useRef<MessageActionsSheetHandle>(null);
  // Who can read the channel (#3536). A 1:1 DM has no list: its two members
  // are already the header.
  const memberSheetRef = useRef<BottomSheetModal>(null);
  const showMemberList = !!openChannel && openChannel.channel.type !== "DM";
  // The sheet closes on a blur or a channel switch, for the mute menu's
  // reason below: this screen stays mounted, and the sheet draws through the
  // app's sheet provider, so left up it would sit over the next channel (a
  // push can switch it to a 1:1 DM, which has no list) or another tab.
  // A profile opened from a row of the list (#5568) pushes a screen, which
  // blurs the thread and closes the list; coming back from it reopens the
  // list, so checking a second member doesn't start from the bare thread
  // (`spec/ui/mobile/patterns.md`: a sheet's way on returns to it). Keyed by
  // channel, so a switch in between reopens nothing.
  const reopenMembersFor = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!channelId) return;
      if (reopenMembersFor.current === channelId) {
        memberSheetRef.current?.present();
      }
      reopenMembersFor.current = null;
      return () => memberSheetRef.current?.dismiss();
    }, [channelId]),
  );
  useEffect(() => {
    if (!showMemberList) memberSheetRef.current?.dismiss();
  }, [showMemberList]);
  // A member's profile, opened by tapping their name, photo or an `@` chip,
  // or a row of the member list: the Directory's profile screen, pushed over
  // the thread (#5568), so a profile reads the same from every door. The
  // thread passes itself, so Message to this DM's own member goes back to it
  // rather than stacking a second copy. The push blurs the thread, which
  // closes the member list; from the list, the list comes back (above).
  const openProfile = useCallback(
    (userId: string) => {
      Keyboard.dismiss();
      router.push({
        pathname: "/member",
        params: channelId ? { userId, channelId } : { userId },
      });
    },
    [router, channelId],
  );
  const openProfileFromList = useCallback(
    (userId: string) => {
      reopenMembersFor.current = channelId ?? null;
      openProfile(userId);
    },
    [channelId, openProfile],
  );
  // Who reacted (#6635): a reaction chip's long-press opens it on that emoji.
  // It reads the message live from the thread's cache through the block
  // list, so it lists what the chips count, and closes on a blur or a channel
  // switch, for the mute menu's reason; back from a profile it reopens.
  const reactors = useReactorsSheet({
    scope: channelId ?? null,
    messageFor: (messageId) => byId.get(messageId),
    blockState,
    viewerId,
    nameFor,
    avatarFor: memberAvatarFor,
    avatarTintFor,
    onOpenProfile: openProfile,
  });
  const openReactors = reactors.open;
  const [actionTarget, setActionTarget] = useState<Omit<
    MessageActionsTarget,
    "reactedWith"
  > | null>(null);
  const openActions = useCallback(
    (message: ChatMessage) => {
      const actions = messageActionsFor(message, viewerId, {
        isMember,
        canReply: canReplyHere,
        canPost: channelCanPost,
        canManageChannel,
        // The audit log (#3909) keeps Frapp's entries: no Delete on one.
        inAuditLog: postCapability.isAuditLog,
      });
      if (!actions.canOpen) return;
      // A sender the roster cannot vouch for most likely joined after it was
      // read. Block is offered regardless; re-reading the roster is what lets
      // the next long-press name them and say they stay in the directory.
      // TanStack dedupes onto a read already in flight.
      if (
        actions.canReport &&
        isBlockableSender(message.sender_id) &&
        isMember(message.sender_id) === null
      ) {
        refetchRoster();
      }
      setActionTarget({
        messageId: message.id,
        // Save to the camera roll, on a message that has files; the row
        // draws only once its attachments read lists a photo.
        photos:
          channelId && message.attachment_count > 0 ? { channelId } : undefined,
        // Add GIF to favorites: the GIF the row shows, a forward's included
        // unless the block list withholds it.
        gif:
          messageGifToFavorite(
            withForwardedMasked(message, blockState, viewerId),
          ) ?? undefined,
        // A forward's copy is copied only where the block list clears its
        // author, as its card draws it (#4864).
        copyText: copyableText(
          withForwardedMasked(message, blockState, viewerId),
        ),
        // Mark unread (#3723): someone else's message. The unread count never
        // counts the viewer's own, an imported row or a blocked member's, so
        // moving the cursor before one of those would change nothing.
        canMarkUnread: actions.canReport && message.kind !== "imported",
        // Copy message link (#3723). A channel message only: this sheet never
        // holds a thread reply, whose link would open on a timeline it's not in.
        link: channelId
          ? messageLinkUrl(webAppOrigin(), { channelId, messageId: message.id })
          : null,
        canReply: actions.canReply,
        // The rule web's row uses (`messageCanStartThread`).
        canStartThread: canThreadHere && messageCanStartThread(message),
        forward: forwardTargetOf(
          message,
          actions.canForward,
          blockState,
          viewerId,
        ),
        canEdit: actions.canEdit,
        canRemovePreview: actions.canRemovePreview,
        // Someone else's message from a real member, where the viewer can
        // post: the system actor and an imported author have nobody to ping.
        canMention:
          actions.canReport &&
          channelCanPost &&
          // An open edit owns the input; a mention would land in the hidden
          // draft instead.
          !staging.isEditing &&
          isBlockableSender(message.sender_id),
        canDelete: actions.canDelete,
        canReport: actions.canReport,
        blockUserId: actions.canBlock ? message.sender_id : null,
        timeOut: timeOutTargetFor(
          message,
          viewerId,
          resolveAuthorName(message, nameFor),
        ),
        mute: muteTargetFor(
          message,
          viewerId,
          resolveAuthorName(message, nameFor),
        ),
        senderName: resolveAuthorName(message, nameFor),
        senderLabel: resolveAuthorLabel(message, nameFor, viewerId),
        sentAt: message.created_at,
        senderInDirectory:
          message.sender_id !== null && isMember(message.sender_id) === true,
        // Read live in `sheetTarget`; here only whether to offer it (#3921).
        // In the audit log (#3909) a flag can only come off.
        flag: canFlagMessage(
          message,
          viewerId,
          canManageChannel,
          postCapability.isAuditLog,
        )
          ? {
              current: message.flag ?? null,
              removeOnly: postCapability.isAuditLog,
            }
          : undefined,
        // Read live in `sheetTarget`; here only whether to offer them (#3723).
        // Pin is the server's `channels:manage` gate, chapter-wide; in the
        // audit log (#3909) only a pinned line offers it, to unpin.
        pin: canChangeMessagePin(
          message,
          canManageChannel,
          postCapability.isAuditLog,
        )
          ? { pinned: !!message.is_pinned }
          : undefined,
      });
      onMenuOpenChange(message.id);
      actionsSheetRef.current?.present();
    },
    [
      onMenuOpenChange,
      blockState,
      canManageChannel,
      channelId,
      canReplyHere,
      canThreadHere,
      channelCanPost,
      isMember,
      nameFor,
      postCapability.isAuditLog,
      refetchRoster,
      staging.isEditing,
      timeOutTargetFor,
      muteTargetFor,
      viewerId,
    ],
  );

  // The viewer's reactions on the sheet's message, read from the cache on
  // every render rather than kept from the long-press: a rollback, or a
  // reaction from their other device, can change them while the sheet is
  // open, and the quick row's selected state and which way a tap goes must
  // follow.
  const sheetTarget = useMemo<MessageActionsTarget | null>(() => {
    if (!actionTarget) return null;
    const current = byId.get(actionTarget.messageId);
    const groups = current && viewerId ? groupReactions(current, viewerId) : [];
    return {
      ...actionTarget,
      reactedWith: groups
        .filter((group) => group.mine)
        .map((group) => group.emoji),
      messageEmojis: groups.map((group) => group.emoji),
      flag: sheetFlag(actionTarget.flag, current?.flag ?? null),
      pin: actionTarget.pin ? { pinned: !!current?.is_pinned } : undefined,
      save: { saved: savedIds.has(actionTarget.messageId) },
    };
  }, [actionTarget, byId, viewerId, savedIds]);

  // A message deleted while its sheet is open (by its sender, a moderator, or
  // the viewer on another device) closes the sheet. A deleted message offers
  // no actions at all (`messageActionsFor`), so the sheet never opens on one,
  // and its rows would otherwise stay live: a quick reaction would be written
  // to a message whose reactions the thread no longer draws (`MessageItem`
  // drops them), and Reply or Edit would stage against `[message deleted]`.
  // Gone from the cache counts the same. The report form, if the member has
  // moved on to it, stays: what they are reporting still happened.
  const sheetMessageGone = actionTarget
    ? (byId.get(actionTarget.messageId)?.is_deleted ?? true)
    : false;
  useEffect(() => {
    if (sheetMessageGone) actionsSheetRef.current?.dismiss();
  }, [sheetMessageGone]);

  const renderItem = useCallback(
    ({ item }: { item: ThreadRow }) => {
      // Unreachable while the gate below withholds the list, and here so the
      // row's non-nullable `viewerId` is narrowed rather than asserted.
      if (!viewerId) return null;
      const replyParent = item.message.reply_to_id
        ? (byId.get(item.message.reply_to_id) ?? null)
        : undefined;
      const placement = layout.get(item.message.client_message_id);
      const row = (
        <ThreadMessageRow
          row={item}
          // The New messages line starts a run, as the day divider does.
          startsRun={
            (placement?.startsRun ?? true) ||
            item.message.client_message_id === dividerKey
          }
          endsRun={placement?.endsRun ?? true}
          startsDay={placement?.startsDay ?? false}
          newMessagesAbove={item.message.client_message_id === dividerKey}
          viewerId={viewerId}
          nameFor={nameFor}
          rosterLoading={rosterLoading}
          roleColorFor={roleColorFor}
          avatarFor={avatarFor}
          replyParent={replyParent}
          blockState={blockState}
          onVote={(id, actionType, payload) =>
            void act(id, actionType, payload)
          }
          onClosePoll={handleClosePoll}
          onCloseCard={handleCloseCard}
          onScheduleFindTime={scheduleFindTime}
          trackEventCard={trackEventCard}
          onRetry={(id) => void retry(id)}
          onDiscard={(id) => void discard(id)}
          onReact={handleReact}
          onUnreact={handleUnreact}
          onOpenActions={openActions}
          onJumpToMessage={memberJumpToMessage}
          onOpenProfile={openProfile}
          onUnblock={handleUnblock}
          maskedRefresh={maskedRefresh}
          onReload={handleReload}
          onOpenThread={canThreadHere ? openThread : undefined}
          threadUnread={threadUnread[item.message.id] ?? 0}
          memberAvatarFor={memberAvatarFor}
          // Nothing in an archived conversation takes a card's answer or
          // Close (#5388).
          takesAnswers={postCapability.takesCardAnswers}
        />
      );
      return (
        // One view, not a fragment: an inverted list's cell is laid out
        // bottom-up (`column-reverse`, in `VirtualizedListCellRenderer`), so
        // a second child of the cell would be drawn above the message. The
        // long-press menu lights the message alone, not the Ask turns under
        // it (#5479).
        <MessageMenuCell
          messageId={item.message.id}
          below={
            // A question this member asked Frapp under this message, for
            // them alone (#4713). Not a row of its own: the list's rows and
            // keys stay the messages'.
            <AskTurnsUnder
              placement={askPlacement}
              rowKey={item.message.client_message_id}
            />
          }
        >
          {/* Its reaction chips open who reacted (#6635). */}
          <SeeReactionsContext.Provider value={openReactors}>
            {row}
          </SeeReactionsContext.Provider>
        </MessageMenuCell>
      );
    },
    // `nameFor` belongs here: it changes identity when the roster resolves, and
    // omitting it leaves a stale closure rendering truncated ids until some
    // other dep happens to change. `roleColorFor` resolves off the same read.
    [
      viewerId,
      nameFor,
      rosterLoading,
      roleColorFor,
      avatarFor,
      retry,
      discard,
      handleReact,
      handleUnreact,
      act,
      handleClosePoll,
      handleCloseCard,
      scheduleFindTime,
      trackEventCard,
      byId,
      layout,
      blockState,
      openActions,
      openProfile,
      memberJumpToMessage,
      handleUnblock,
      maskedRefresh,
      handleReload,
      canThreadHere,
      openThread,
      threadUnread,
      memberAvatarFor,
      askPlacement,
      dividerKey,
      openReactors,
      postCapability.takesCardAnswers,
    ],
  );

  const { isOffline: appOffline, writeBlockedReason } = useConnection();

  const composerPlus = useComposerPlus({
    channelId,
    channel: {
      sendPoll,
      sendFindTime,
      postTask,
      linkTask,
      trackEventCard,
      photos,
      sendGif,
    },
    replying: staging.context?.kind === "reply",
    offline: appOffline,
    onPhoto: handleAttach,
    draft: staging,
  });

  // The channel and reply on screen when a schedule settles, which may not
  // be the ones it was opened on.
  const scheduledReplyRef = useRef({
    channelId,
    replyToId: staging.replyToId,
  });
  useLayoutEffect(() => {
    scheduledReplyRef.current = { channelId, replyToId: staging.replyToId };
  }, [channelId, staging.replyToId]);
  const cancelReply = replyContext?.onCancel;
  const handleScheduled = useCallback(
    (done: {
      channelId: string;
      photoKeys: string[];
      replyToId: string | null;
    }) => {
      const shown = scheduledReplyRef.current;
      if (shown.channelId !== done.channelId) return;
      for (const key of done.photoKeys) removePhoto(key);
      if (done.replyToId && shown.replyToId === done.replyToId) cancelReply?.();
    },
    [cancelReply, removePhoto],
  );

  // Scheduling the draft to post later (#4956): a long press on Send, and
  // the line above the composer that opens the member's Scheduled list.
  // Scheduling needs posting here; the list of what the member scheduled
  // needs only reading, so a message that failed for lost posting can still
  // be seen and deleted. The draft is set without a typing ping: it is not
  // the member typing.
  const scheduleSend = useScheduleSend({
    channelId: channelId ?? null,
    canSchedule: !postCapability.isAuditLog && channelCanPost,
    showList: !postCapability.isAuditLog,
    draft,
    refusal: scheduleRefusal({
      text: draft,
      photos,
      asksFrapp: namesFrapp(draft),
      writeBlocked: writeBlockedReason,
    }),
    picksFor: staging.picksFor,
    bodyFor: staging.bodyFor,
    setDraft,
    draftPicks,
    restoreDraftFor,
    // The photos and the reply go with it (#4971), and leave the tray and
    // the strip once it is scheduled, if they are still the ones on screen.
    photos,
    replyToId: staging.replyToId,
    onScheduled: handleScheduled,
  });

  const notificationPrefsQuery = useChannelNotificationPreferences();
  const notificationLevel = useMemo(
    () =>
      selectChannelNotificationLevel(notificationPrefsQuery.data, channelId),
    [notificationPrefsQuery.data, channelId],
  );
  const failedChannelId = setNotificationLevel.isError
    ? setNotificationLevel.variables?.channelId
    : undefined;
  // Scoped to the channel the failed write was for. Do not `reset()` when
  // `isError` flips true — that hid this alert on the channel that failed.

  // The mute trigger lives in the header, but its menu is drawn by
  // `NotificationLevelMenu` as the last child below, over the thread (#2033).
  // It hangs under the header, right-aligned with the trigger: the trigger's
  // frame is relative to the header, which spans the same width as the
  // overlay, so the header's width minus the trigger's right edge is the
  // overlay's `right`.
  const muteMenu = useNotificationLevelMenu({
    level: notificationLevel,
    levelSource: selectLevelSource(notificationPrefsQuery.data, channelId),
    disabled: !channelId,
    writeBlockedReason,
    hasActions: true,
  });
  const [headerFrame, setHeaderFrame] = useState({ bottom: 0, width: 0 });
  const [muteTriggerRight, setMuteTriggerRight] = useState(0);
  // The open menu takes every tap on this screen, and the screen stays
  // mounted across a blur and a channel switch. Left open, it would come back
  // over the next channel and swallow that thread's taps.
  const closeMuteMenu = muteMenu.close;
  useFocusEffect(
    useCallback(() => {
      if (!channelId) return;
      return () => closeMuteMenu();
    }, [channelId, closeMuteMenu]),
  );

  // The image viewer (#2874) opens the photo pager over the whole window.
  // It closes on a blur or a channel switch for the mute menu's reason: left
  // open, it would come back over the next channel.
  const imageViewer = useImageViewer();
  const closeImageViewer = imageViewer.close;
  useFocusEffect(
    useCallback(() => {
      if (!channelId) return;
      return () => closeImageViewer();
    }, [channelId, closeImageViewer]),
  );
  // It also closes when its message stops being drawn in full: deleted,
  // tombstoned or held by the block list, or gone from the thread. Reset
  // during render, so no frame draws an image the thread no longer shows.
  const viewedMessageId = imageViewer.target?.messageId;
  if (
    viewedMessageId &&
    !thread.rows.some(
      (row) =>
        row.message.id === viewedMessageId &&
        row.visibility === "visible" &&
        !row.message.is_deleted,
    )
  ) {
    closeImageViewer();
  }
  const imageViewerOpen = imageViewer.target !== null;

  // The form page (#3926 step 3) covers the thread like the image viewer. It
  // is handed the card's live row on every render, so a Close form reaches an
  // open page, and closes on a blur, a channel switch or the card's delete
  // (`useFormFillHost`).
  const { state: formFill, message: filledRow } = useFormFillHost(
    thread.rows,
    channelId,
    deletedIds,
  );
  const overlayOpen = imageViewerOpen || formFill.messageId !== null;

  // The app-wide connection pill (`components/network-banner.tsx`) says what
  // this thread's realtime transport is doing, folded with the app's own
  // connection state, so the thread draws no connection band of its own
  // (`spec/ui/resilience/connection-state.md` § One indicator).
  //
  // Only while focused: this tab screen stays mounted after the member
  // leaves it, and a hidden thread's transport must not reach the pill on
  // Events or More, where "messages you send go out when you reconnect"
  // would promise a queue that isn't there.
  const threadFocused = useIsFocused();
  useReportOpenChatTransport(channelId && threadFocused ? connection : null);

  return (
    // Every edge: the tab layout draws no navigator header (#2485), so the
    // `‹ #name` bar below is the top of the screen.
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right", "bottom"]}
    >
      <KeyboardAvoidingArea
        style={styles.flex}
        // The area runs to the bottom inset this SafeAreaView pads, so on
        // Android it rises by the keyboard's height less that inset (#4010).
        atScreenBottom
        // Everything the image viewer covers, out of the accessibility tree
        // while it is open, as the mute menu's wrapper below does for the
        // menu. Either avoiding view hands these to the View it renders.
        collapsable={false}
        accessibilityElementsHidden={overlayOpen}
        importantForAccessibility={overlayOpen ? "no-hide-descendants" : "auto"}
      >
        {/*
          Everything the mute menu covers, out of the accessibility tree while
          the menu is up: its overlay's `accessibilityViewIsModal` is iOS-only,
          so without this TalkBack could reach the thread, and the composer's
          keyboard, under it. `collapsable={false}` keeps this one native view;
          otherwise toggling the two props re-parents the whole thread.
          spec/ui/mobile/patterns.md § Overlays.
        */}
        <View
          style={styles.flex}
          collapsable={false}
          accessibilityElementsHidden={muteMenu.visible}
          importantForAccessibility={
            muteMenu.visible ? "no-hide-descendants" : "auto"
          }
        >
          {/*
          The Canvas draws a `‹` here (s05, canvas-screens.dc.html:163). It is
          the drawn twin of the iOS edge swipe and Android's back, which pop
          the thread off the stack (`spec/ui/mobile/navigation.md` § Going
          back).
        */}
          <View
            style={styles.header}
            onLayout={(event) => {
              const { y, height, width } = event.nativeEvent.layout;
              setHeaderFrame({ bottom: y + height, width });
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Back to ${below?.title?.toLowerCase() ?? "chat"}`}
              hitSlop={12}
              // Pops the thread, as the edge swipe does, to whatever opened
              // it (Chat home, a member's card, a notification), and to Chat
              // home when nothing is under it (`lib/back-target.ts`).
              onPress={() => (below ? below.goBack() : goBackTo(router, "/"))}
              style={({ pressed }) => (pressed ? styles.pressed : null)}
            >
              <BackGlyph color={brand.accent} />
            </Pressable>
            {/*
              The description sits under the name on a phone: web's one-line
              "# name • description" has no room at this width.
            */}
            {/*
              In a chapter channel the name opens the channel's menu (#6535,
              Winston, 2026-12-01): the Chats list's long-press actions,
              Display included, and for a manager Edit channel, the door to
              its settings (#6555 opened them from here directly), as Slack,
              Discord and WhatsApp open a conversation's details from its
              name. A DM's name opens nothing.
            */}
            <Pressable
              style={({ pressed }) => [
                styles.headerText,
                pressed ? styles.pressed : null,
              ]}
              disabled={!channelMenuOpen}
              // One element only when it opens something, and still the
              // screen's heading then, so heading navigation finds it and the
              // description is read with the name; the hint says what a
              // double tap does.
              accessible={channelMenuOpen}
              accessibilityRole={channelMenuOpen ? "header" : undefined}
              accessibilityLabel={
                channelMenuOpen
                  ? [headerTitle, headerDescription].filter(Boolean).join(", ")
                  : undefined
              }
              accessibilityHint={
                channelMenuOpen ? CHANNEL_OPTIONS_HINT : undefined
              }
              onPress={openChannelMenu}
              testID="chat-thread-header-title"
            >
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={styles.headerName}
              >
                {headerTitle}
              </Text>
              {headerDescription ? (
                <Text numberOfLines={1} style={styles.headerDescription}>
                  {headerDescription}
                </Text>
              ) : null}
            </Pressable>
            {canCatchUpHere ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={CHAT_CATCH_UP_COPY.name}
                testID="header-catch-up-button"
                onPress={() => {
                  Keyboard.dismiss();
                  startChannelCatchUp();
                }}
                style={({ pressed }) => [
                  styles.headerCatchUpButton,
                  pressed && styles.headerCatchUpButtonPressed,
                ]}
              >
                <Text style={styles.headerCatchUpLabel} numberOfLines={1}>
                  {CHAT_CATCH_UP_COPY.name}
                </Text>
              </Pressable>
            ) : null}
            {channelId && showMemberList ? (
              <ChannelMembersButton
                // The keyboard first, as every sheet door here does (#4142):
                // a sheet opened over the open keyboard sits under it on iOS.
                onPress={() => {
                  Keyboard.dismiss();
                  memberSheetRef.current?.present();
                }}
              />
            ) : null}
            {channelId ? (
              <NotificationLevelControl
                menu={muteMenu}
                onLayout={(event) => {
                  const { x, width } = event.nativeEvent.layout;
                  setMuteTriggerRight(x + width);
                }}
              />
            ) : null}
          </View>
          {channelId && failedChannelId === channelId ? (
            <Text accessibilityRole="alert" style={styles.saveError}>
              Notification level not saved
            </Text>
          ) : null}

          {channelId ? (
            <BlockListNotice
              status={blockList.status}
              heldCount={thread.heldCount}
              onRetry={blockList.retry}
              isRetrying={blockList.isRetrying}
              isPaused={blockList.isPaused}
            />
          ) : null}

          {/*
            A new member's welcome card (#5627), in the chapter's default
            channel only, where chat home lands them after s03.
          */}
          {openChannel && !isDirectChannel(openChannel.channel) ? (
            <WelcomeCard channelId={openChannel.channel.id} />
          ) : null}

          {channelId && important.total > 0 && nextImportant ? (
            <ImportantStrip
              total={important.total}
              onShow={showImportant}
              onDismiss={important.dismiss}
            />
          ) : null}

          {/*
            The open summary, in the channel under its header; folded, one
            strip in the same place leads back to it. Otherwise the offer on
            a channel opened with many new messages.
          */}
          {catchUp.block}
          {catchUp.waiting ? (
            <CatchUpStrip
              line={CHAT_CATCH_UP_COPY.resume_line}
              action={CHAT_CATCH_UP_COPY.resume_action}
              onAction={catchUp.resume}
              onDismiss={catchUp.drop}
              dismissLabel={CHAT_CATCH_UP_COPY.close}
            />
          ) : catchUpOffer ? (
            <CatchUpStrip
              line={catchUpOffer}
              action={CHAT_CATCH_UP_COPY.offer_action}
              onAction={() => {
                setArrival((previous) => ({
                  ...previous,
                  offerDismissed: true,
                }));
                startChannelCatchUp();
              }}
              onDismiss={() =>
                setArrival((previous) => ({
                  ...previous,
                  offerDismissed: true,
                }))
              }
            />
          ) : null}

          {/* Ready once the skeleton below gives way, to rows or to a state. */}
          <ScreenReady
            ready={
              !channelId ||
              unavailable ||
              !!loadError ||
              (!viewerId && viewerQuery.isError) ||
              (!isLoading && !!viewerId)
            }
          />
          {!channelId ? (
            <View style={styles.stateBlock}>
              <Text style={styles.stateTitle}>No channel selected</Text>
              <Text style={styles.stateBody}>
                Open a channel from Chat to see its messages.
              </Text>
            </View>
          ) : unavailable ? (
            // Realtime refused the channel: deleted, or the member's access
            // went (#5765). Ahead of the load error, because the channel's own
            // reads are refused too once the list is read again. The header's
            // Back is the way out, as on any thread; web's line carries a
            // Browse channels link instead, having no Back.
            <View style={styles.stateBlock} testID="chat-channel-unavailable">
              <Text style={styles.stateTitle}>{CHANNEL_UNAVAILABLE_TITLE}</Text>
              <Text style={styles.stateBody}>{CHANNEL_UNAVAILABLE_BODY}</Text>
            </View>
          ) : loadError ? (
            // Ahead of the identity gate, as on web (#2243): a failed read
            // must not hide behind the loading skeleton while `/users/me` is
            // still in flight.
            // With a Retry: the channel query never refetches on its own
            // (`staleTime: Infinity`), so without one the member's only way
            // back was leaving the channel and returning.
            <View style={styles.stateBlock}>
              <ErrorState
                title="Couldn't load messages"
                body={describeLoadFailure(loadError)}
                onRetry={reload}
                isRetrying={isReloading}
              />
            </View>
          ) : !viewerId && viewerQuery.isError ? (
            <View style={styles.stateBlock}>
              <ErrorState
                title="Couldn't load your account"
                body="Chat needs to know which messages are yours before it can show them."
                onRetry={() => void viewerQuery.refetch()}
                isRetrying={viewerQuery.isFetching}
              />
            </View>
          ) : isLoading || !viewerId ? (
            // An unresolved viewer is "not readable yet", the same as messages
            // still loading (#2250). Rendering rows now would paint the
            // member's own messages as incoming, then flip them when identity
            // lands; messages can arrive from cache well before `/users/me`.
            // Message-shaped, at the bottom where the rows will land (§10).
            <ThreadSkeleton channelId={channelId} />
          ) : thread.rows.length === 0 && thread.heldCount === 0 ? (
            // Counted after the block list, held rows included: a channel whose
            // only messages are being held is not an empty channel, and the
            // notice above is what explains the gap.
            // Not an empty-state card: the channel's start, at the bottom
            // where its first message will land (`writing.md` § Chat
            // (dashboard), Channel start). It scrolls, so a long description
            // on a short screen (keyboard up) stays reachable. Until the
            // channel's row is known there is no name to welcome anyone to:
            // nothing while it is still being read, then the bare
            // start-of-history caption if the read found nothing.
            <ScrollView
              style={styles.flex}
              contentContainerStyle={styles.channelStartSlot}
              keyboardShouldPersistTaps="handled"
            >
              {onlyDeletedLoaded && hasOlder ? (
                // Every loaded message was deleted and older history
                // remains: not the channel's start. The effect beside
                // `handleLoadOlder` is reading the next page; the edge says
                // so, or offers Retry when that read failed.
                <ThreadHistoryEdge
                  hasOlder
                  isLoadingOlder={isLoadingOlder}
                  olderError={olderError}
                  onLoadOlder={handleLoadOlder}
                />
              ) : (
                (channelStart ??
                (channelQuery.isFetching ? null : (
                  <ThreadHistoryEdge
                    hasOlder={false}
                    isLoadingOlder={false}
                    olderError={false}
                    onLoadOlder={handleLoadOlder}
                  />
                )))
              )}
              {/* Asked of Frapp in a channel with no messages yet (#4713). */}
              <AskTurnsUnder
                placement={askPlacement}
                rowKey={ASK_TURNS_ABOVE_ALL}
              />
            </ScrollView>
          ) : (
            // The rows reach the image viewer through this, not through a
            // prop threaded down the row and its body.
            <ImageViewerContext.Provider value={imageViewer.open}>
              <FormFillContext.Provider value={formFill.open}>
                {/* Which `@`-tokens in the rows really pinged someone. */}
                <MentionChipTargetsContext.Provider value={mentionChipTargets}>
                  {/* The list and the jump control over its corner. Measured
                      by the long-press menu, to tell whether the message it
                      acts on is still in view above it (#5479). */}
                  <MessageMenuFocusProvider value={menuFocus}>
                    <View
                      ref={menuListRef}
                      collapsable={false}
                      style={styles.flex}
                    >
                      {/* Behind the messages only (#3973, #3779). */}
                      <ChatBackground channelId={channelId ?? null} />
                      <FlatList
                        // One list per channel. The screen stays mounted across a
                        // switch, so a shared list kept the last channel's scroll
                        // offset and opened a cached channel mid-history, with no
                        // jump control to say so. A fresh list opens at offset 0,
                        // the newest message.
                        key={channelId ?? undefined}
                        ref={listRef}
                        onScrollToIndexFailed={handleScrollToIndexFailed}
                        viewabilityConfigCallbackPairs={viewabilityPairs}
                        data={inverted}
                        renderItem={renderItem}
                        // `client_message_id` is always present and is stable across
                        // the optimistic → confirmed transition, which the server id
                        // is not.
                        keyExtractor={(item) => item.message.client_message_id}
                        inverted
                        // A new message is inserted at index 0, the scroll origin of
                        // an inverted list, so without this every arrival moved what
                        // a member reading back through history was reading by a
                        // row. The native scroll view keeps the first visible row
                        // where it was (iOS, and Android's Fabric scroll view in RN
                        // 0.86, which this app runs) and, within
                        // `FOLLOW_ARRIVALS_WITHIN` of the newest message, scrolls on
                        // to show the arrival instead. Older pages append at the far
                        // end, which this never touches.
                        maintainVisibleContentPosition={MAINTAIN_POSITION}
                        onScroll={latest.onScroll}
                        // The member's own drag: from then on the open
                        // leaves the list where they put it, rather than
                        // holding the "New messages" line (`useNewMessages`)
                        // or bringing back the swipe's place (#6641).
                        onScrollBeginDrag={handleScrollBeginDrag}
                        onLayout={latest.onLayout}
                        // A tap on a reaction, link, photo, quote or Retry acts at
                        // once with the keyboard up; React Native's default spent
                        // that tap on dismissing the keyboard. Dragging the thread
                        // puts the keyboard away, as every messenger does, and so
                        // does a tap on a message (`MessageRowFrame`, and a
                        // card's own `ChatCardShell` for its body, #3461).
                        // `on-drag` rather than iOS's `interactive`, on both: the
                        // avoiding view under the composer follows keyboard frame
                        // events, which an interactive drag only sends at its end,
                        // so the composer would hang in mid-air while the keyboard
                        // followed the finger down.
                        keyboardShouldPersistTaps="handled"
                        keyboardDismissMode="on-drag"
                        onEndReached={handleEndReached}
                        onEndReachedThreshold={0.5}
                        // An inverted list draws its footer at the top, above the
                        // oldest loaded row.
                        ListFooterComponent={historyEdge}
                        contentContainerStyle={styles.listContent}
                        style={styles.flex}
                      />
                      {floatingDay || unread.direction ? (
                        <ThreadTopFloat>
                          {floatingDay ? (
                            <FloatingDay label={floatingDay} />
                          ) : null}
                          {unread.direction ? (
                            <NewMessagesPill
                              count={unread.count}
                              direction={unread.direction}
                              onJump={unread.jump}
                              onMarkRead={unread.markRead}
                            />
                          ) : null}
                        </ThreadTopFloat>
                      ) : null}
                      {latest.showsJump ? (
                        <JumpToLatestButton
                          hasNew={latest.hasNewBelow}
                          onPress={() => jumpToLatest()}
                        />
                      ) : null}
                    </View>
                  </MessageMenuFocusProvider>
                </MentionChipTargetsContext.Provider>
              </FormFillContext.Provider>
            </ImageViewerContext.Provider>
          )}

          {/*
          Always mounted, so someone starting or stopping typing moves nothing
          above it. While the draft names `@Frapp` it says instead what Send
          will do (#4713), before it does it: the line is already there, so
          saying so moves nothing either. The caption Text is always there too: when nobody types it
          holds a non-breaking space, so the line it reserves is the caption's
          own line box, scaled with the system text size like the words it
          stands in for. Empty, it is hidden from a screen reader rather than
          read as a blank element. It is not a live region, as it never was: a
          line that changes with every keystroke pause would talk over the
          thread.
          */}
          <View
            testID="typing-line"
            style={styles.typingSlot}
            accessibilityElementsHidden={composerLine === null}
            importantForAccessibility={
              composerLine === null ? "no-hide-descendants" : "auto"
            }
          >
            <Text style={styles.typing} numberOfLines={1}>
              {composerLine ?? TYPING_LINE_BLANK}
            </Text>
          </View>

          {/*
          react/unreact and inline card actions (poll votes, #528) have no
          failed-row equivalent to render inline — chat-core's rollback of
          the optimistic state is silent — so this banner is the only report
          of a rejected reaction or vote (#999). `reactionError` takes
          priority since the two can't fire from the same tap; dismissible
          because, unlike `sendError`, there is nothing to retry or discard.
        */}
          {reactionError || actionError ? (
            <View
              style={styles.reactionErrorBanner}
              accessibilityLiveRegion="polite"
            >
              <Text style={styles.reactionErrorText}>
                {reactionError ?? actionError}
              </Text>
              <IconButton
                label="Dismiss"
                onPress={reactionError ? clearReactionError : clearActionError}
              >
                <CloseGlyph color={tokens.color.text.mutedForeground} />
              </IconButton>
            </View>
          ) : null}

          {/*
          The composer stays enabled offline **on purpose**. `sendMessage`
          enqueues to the outbox and returns before it ever touches the network
          (`chat-client.ts` — "the row is safely queued; the reconnect flush
          will POST it"), and the runtime re-flushes on every reconnect. Gating
          the input on connectivity would make composing-while-offline
          impossible, which is the whole failure the outbox exists to prevent,
          and would contradict the banner directly above it.
        */}
          {/* The audit log (#3909): only Frapp posts there, so there is no
              composer at all, just the line that says so. */}
          {unavailable ? null : postCapability.isAuditLog ? (
            <Text
              style={styles.auditLogNote}
              accessibilityRole="text"
              testID="chat-audit-log-note"
            >
              {AUDIT_LOG_COMPOSER_NOTE}
            </Text>
          ) : (
            <ChatComposer
              value={staging.value}
              onChangeText={staging.onChangeText}
              onSend={handleSend}
              canSend={canSend && canPostNow && !staging.isSavingEdit}
              context={staging.context}
              mentionCandidates={mentionPicker.members}
              avatarFor={memberAvatarFor}
              avatarTintFor={avatarTintFor}
              mentionRoles={mentionPicker.roles}
              onPickMember={addMentionPick}
              taskMentions={taskMentions}
              onPickTask={staging.addTaskPick}
              taskPickLabels={staging.taskPickLabels}
              ask={mayAskHere ? { naming: asksFrapp } : null}
              dictationTarget={channelId}
              tidyDictation={
                !!openChannel && !isDirectChannel(openChannel.channel)
              }
              placeholder={composerPlaceholder}
              // A send that never reached the outbox has no failed row to show
              // (nothing was queued), so this line is the only report of it.
              //
              // Offline is not said here: #501's "clearly labeled" half is the
              // app-wide pill, whose sentence carries the queue's promise while
              // a chat is open (`spec/ui/resilience/connection-state.md` § One
              // indicator). `lib/connection/state.ts` holds the rule for the
              // surfaces that have to block instead.
              disabledHint={
                // A failed pick is newer than a refusal to ask: Send clears
                // `attachError` before it refuses.
                attachError ??
                askNotice ??
                staging.editError ??
                sendError ??
                // `canSend` first. It is false until `ctx` resolves, and
                // `ChatComposer` keys `editable` on it. The channel-level
                // `can_post` gate (#704) comes next.
                (!canSend
                  ? "Connecting to chat…"
                  : !channelCanPost
                    ? postRefusalHint(postCapability)
                    : timedOutHint)
              }
              hintTone={
                askNotice || sendError || attachError || staging.editError
                  ? "error"
                  : "muted"
              }
              // An edit changes text only, so the staged photos and the + stand
              // aside until it is saved or cancelled.
              photos={staging.isEditing ? undefined : photos}
              // The + (#3865): Photo, Poll, Sign-up sheet, Event, Task and Service hours, in
              // a sheet that greys what can't work this second and says why
              // (offline Photo among them: an upload has no outbox).
              onOpenPlus={staging.isEditing ? undefined : composerPlus.openPlus}
              plusDisabled={!canPostNow}
              slashCommandModel={
                staging.isEditing || !canPostNow
                  ? undefined
                  : composerPlus.model
              }
              onPickSlashCommand={
                staging.isEditing || !canPostNow
                  ? undefined
                  : composerPlus.openForm
              }
              onRemovePhoto={removePhoto}
              onRetryPhoto={retryPhoto}
              isPicking={isPicking}
              // The camera, in the field beside the mic (#6464; Paul's pick
              // of 2026-12-01): its shot joins the tray like Photo's picks.
              // Greyed where Photo's row is: offline (an upload has no
              // outbox; the connection pill says so) or a full tray.
              onCamera={
                staging.isEditing || !canPostNow ? undefined : handleCamera
              }
              cameraDisabled={appOffline || photoRoom < 1}
              onSchedule={
                canSend && !timedOutHint && !staging.isSavingEdit
                  ? scheduleSend.openSchedule
                  : undefined
              }
              scheduled={scheduleSend.scheduled}
            />
          )}
        </View>
        {/* Where the keyboard would be, while the long-press menu is (#5479). */}
        <MessageMenuRoom room={menuRoomHeight} shown={menuShown} />
        {/*
          Last, so it is above the header, the inverted list and the composer
          in paint order and in hit-testing (#2033). The menu used to hang off
          the header as an overflowing absolute child: it drew over the list,
          but its taps landed on the list.
        */}
        {channelMenu.menu}
        <NotificationLevelMenu
          menu={muteMenu}
          actions={headerMenuActions}
          isSaving={setNotificationLevel.isPending}
          anchor={{
            top: headerFrame.bottom,
            right: Math.max(0, headerFrame.width - muteTriggerRight),
          }}
          onChange={(level) => {
            if (channelId) setNotificationLevel.mutate({ channelId, level });
          }}
        />
      </KeyboardAvoidingArea>
      <ChannelMemberSheet
        ref={memberSheetRef}
        channelId={channelId ?? null}
        onOpenProfile={openProfileFromList}
      />
      {composerPlus.sheets}
      {scheduleSend.sheets}
      {catchUp.sheets}
      {channelAsk?.sheets}
      <MessageActionsSheet
        ref={actionsSheetRef}
        target={sheetTarget}
        height={menuHeight}
        onDismiss={() => onMenuOpenChange(null)}
        nameFor={nameFor}
        viewerId={viewerId}
        onSenderDeparted={markDeparted}
        onReply={staging.startReply}
        onStartThread={openThreadFor}
        onEdit={staging.startEdit}
        onRemovePreview={handleRemovePreview}
        onDelete={handleDelete}
        onMention={handleMention}
        onTimeOut={timeoutHere.open}
        onMute={timeoutHere.openMute}
        onMarkUnread={handleMarkUnread}
        onReact={handleReact}
        onUnreact={handleUnreact}
        onFlag={handleFlag}
        onSetPinned={handleSetPinned}
        onSetSaved={handleSetSaved}
        onRemind={handleRemind}
      />
      {timeoutHere.sheet}
      {reactors.sheet}
      <MessageListSheet
        ref={listSheetRef}
        kind={listKind}
        channelId={channelId ?? null}
        nameFor={nameFor}
        onOpen={openListedMessage}
        onRemoveSaved={(messageId) => handleSetSaved(messageId, false)}
        onOpenLink={channelLinks.openLink}
      />
      {channelLinks.sheet}
      {/*
        Last, so it is above the header, the thread, the composer and the mute
        menu in paint order and in hit-testing (#2033). The actions sheet
        before it draws through the app's sheet provider, not here.
      */}
      <FormFillPage state={formFill} message={filledRow} nameFor={nameFor} />
      <ImageViewer viewer={imageViewer} />
      {/* Over the composer, as the task screen's: a Links row's Done, Hide
          or Remove, for a few seconds (#5779). */}
      {channelLinks.undoBar}
    </SafeAreaView>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: tokens.color.surface.background,
    },
    flex: {
      flex: 1,
    },
    // No gap and no side padding: each row carries its own (16pt sides, 16
    // above a run and 2 above a follow-on), because the compact layout's
    // spacing is what tells one run from the next (components.md §11).
    listContent: {
      paddingVertical: tokens.spacing.sm,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.lg,
      paddingTop: tokens.spacing.sm,
      paddingBottom: tokens.spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: tokens.color.border.hairline,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
    },
    headerName: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.foreground,
    },
    headerDescription: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    headerCatchUpButton: {
      paddingHorizontal: tokens.spacing.sm + 2,
      paddingVertical: tokens.spacing.xs + 2,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.gold.askText,
      backgroundColor: tokens.color.surface.card,
      minHeight: 32,
      justifyContent: "center",
    },
    headerCatchUpButtonPressed: {
      opacity: 0.72,
    },
    headerCatchUpLabel: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.gold.askText,
    },
    channelStartSlot: {
      flexGrow: 1,
      justifyContent: "flex-end",
    },
    saveError: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.sm,
    },
    pressed: {
      opacity: 0.6,
    },
    typingSlot: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xs,
    },
    typing: {
      ...typeRole({
        ...tokens.typography.role.caption,
        lineHeight: TYPING_LINE_HEIGHT,
      }),
      color: tokens.color.text.muted,
    },
    reactionErrorBanner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.sm,
      backgroundColor: tokens.color.surface.surface1,
      borderTopWidth: 1,
      borderTopColor: tokens.color.border.hairline,
    },
    // Sits where the composer would, with its hairline and padding.
    auditLogNote: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      borderTopWidth: 1,
      borderTopColor: tokens.color.border.hairline,
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.md,
      backgroundColor: tokens.color.surface.background,
    },
    reactionErrorText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
      flex: 1,
    },
    stateBlock: {
      flex: 1,
      gap: tokens.spacing.sm,
      alignItems: "center",
      justifyContent: "center",
      padding: tokens.spacing.xl,
    },
    stateTitle: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    stateBody: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
      textAlign: "center",
    },
  });
}

/**
 * The sheet's Flag row with the message's flag read live. A remove-only row
 * (the audit log, #3909) whose flag has since come off has nothing left to
 * offer, so it draws no row.
 */
function sheetFlag(
  offered: MessageActionsTarget["flag"],
  current: ChatMessageFlag | null,
): MessageActionsTarget["flag"] {
  if (!offered) return undefined;
  if (offered.removeOnly && current === null) return undefined;
  return { ...offered, current };
}
