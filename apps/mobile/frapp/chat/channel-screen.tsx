import { failureLine } from "@repo/hooks/error-copy";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import { channelWriting } from "@repo/chat-core/channel-writing";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { olderFillsIn } from "@repo/chat-core/history";
import { FORMAL_CHAT_DENSITY } from "@repo/chat-core/density";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { channelAllowsThreads } from "@repo/chat-core/message-actions";
import { reactionToggle } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { useComposerCard } from "@repo/hooks/use-composer-card";
import { useComposerTarget } from "@repo/hooks/use-composer-target";
import { useConversationDraft } from "@repo/hooks/use-conversation-draft";
import { useConversationRows } from "@repo/hooks/use-conversation-rows";
import { useMovedIn } from "@repo/hooks/use-moved-in";
import { useRosterLookups } from "@repo/hooks/use-roster-lookups";
import {
  ConversationPeopleProvider,
  conversationTitle,
  isCouncilRow,
  isOutsideRow,
  useAskPostStage,
  useConversationPeople,
  useConversationReaders,
  useConversationOpenMark,
  useConversationReadCursor,
  useMemberDisplayNames,
  useMyPermissions,
  useRosterCatchUp,
  useViewerUserId,
  useComposerSendLater,
  useImportantMessages,
  useComposerHold,
  useIsCouncil,
} from "@repo/hooks";
import { useConversationFace } from "@repo/hooks/conversation-face";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { gifComposerCard } from "@repo/chat-core/composer-card";
import * as Sentry from "@sentry/react-native";
import {
  CHANNEL_MEETING_WORDS,
  channelMeetingTitleLine,
  useChannelMeeting,
} from "@repo/hooks/channel-meeting";
import { useNowDate } from "@repo/hooks/use-now";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useReceipt } from "@repo/hooks/conversation-receipt";
import { useAlbumOffer } from "@repo/hooks/use-photo-burst-offer";
import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts } from "@repo/hooks/tab-counts";
import {
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  can,
  channelTakesCardAnswers,
  isBetweenChapters,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
  SHELL_WORDS,
  TAB_COUNT_WORDS,
  SIDE_PANE_WORDS,
  type MentionPick,
  type MentionRolePick,
  MESSAGE_MENU_WORDS,
  NO_DRAFT_PICKS,
} from "@repo/validation";
import { type StackRoute, screenBelowName } from "@/lib/back-target";
import { useChatDensity } from "@/lib/chat/chat-density";
import { useKeepLastChannel } from "@/lib/chat/last-channel";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import { SeeReactionsContext } from "@/lib/chat/see-reactions";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { blockListNotice } from "@repo/chat-core/block-copy";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { asRoute } from "@/lib/href";
import { useTapLeft, useTapTiming } from "@/lib/notifications/tap-timing";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import {
  albumPath,
  channelPinnedPath,
  channelSearchPath,
  createPath,
  eventPath,
  membersPath,
  otherPersonPath,
  resourceFilePath,
  taskPath,
  threadPath,
  TAB_KEYS,
  tabLabel,
} from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import type { WayBack } from "@repo/ui/phone/way-back";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Symbol } from "@repo/ui/phone/symbol";
import { TopName } from "@repo/ui/phone/top-name";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { AskCardForms } from "../ask/ask-card-forms";
import { useAskAboutRow } from "../ask/ask-from";
import { useChapterModules } from "./chapter-modules";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { errorToast, tellAs, toast } from "@repo/ui/phone/toast";
import { useConversationBackground } from "@repo/hooks/conversation-background";
import { ChatBackground } from "@repo/ui/phone/chat-background";
import { useConnection } from "@/lib/connection/use-connection";
import { Composer, type ComposerSend } from "./composer";
import { ComposerHeld, ComposerRefusal } from "./composer-box";
import { EventInviteSheet } from "./event-invite-sheet";
import { useComposerAttach } from "./composer-attach";
import { useComposerMentions } from "@repo/hooks/composer-mentions";
import { Scheduled } from "./scheduled";
import { useConversationChecks } from "./conversation-checks";
import { useConversationMenu } from "./conversation-menu";
import { useOpenFindTimeSchedule } from "./find-time-schedule";
import { useForward } from "./use-forward";
import { minutesArrivalRoute } from "../resources/open-file";
import { ChannelAskStage, useChannelAsk } from "../ask/ask-in-channel";
import { useJumpRequests } from "./jump-request";
import { useMessageActions } from "./message-actions";
import { HeldConversation } from "./message-menu";
import { TypingRow } from "./typing-row";
import { useMessageJump } from "@repo/hooks/message-jump";
import type { RowKit } from "./message-row";
import { OnBackground } from "@repo/ui/phone/message-words";
import { useReactorsSheet } from "./reactors-sheet";
import { useRowPeople } from "./row-people";
import {
  ChannelMissing,
  ConversationFrame,
  ConversationStage,
  InRoom,
  type ScreenChannel,
  useScreenChannel,
  Waiting,
} from "./screen-channel";
import { BlockListLine } from "./block-list-line";
import { MakeAlbumDialog } from "./album-offer";
import { ImportantLine } from "./important-line";
import { SignedInCard } from "./signed-in-card";
import { JumpLine } from "./jump-line";
import { Timeline } from "./timeline";

/**
 * One channel on the phone (#6851, the phone's half of R6Chat), pushed over
 * the Chat tab with the way back to the list: the channel's name, its
 * messages, and the composer at the foot, which rises with the keyboard.
 *
 * Everything under it is today's chat, not a copy of it: the open channel's
 * messages, realtime and outbox (`useChatChannel`), the block list, and the
 * read cursor and "New" line (`useConversationReadCursor`, one hook with
 * web's new chat). The screen stays mounted under one pushed over it, so
 * the read cursor and the connection follow its focus, not its mount: it is
 * the viewed channel, and its connection is the app-wide pill's, only while
 * it is the screen in front (realtime-resilience rule 5). A channel the
 * member can no longer read says so in place of its messages and composer
 * (rule 8, as today's thread does).
 *
 * The channel's background, or the chapter's, sits behind the messages
 * (`ChatBackground`; Paul's pick of 2026-12-03 on #6450 keeps today's
 * backgrounds in the new look). The messages scroll under its name and the
 * composer (#7834), so it runs under both, behind the messages wherever
 * they are.
 *
 * A direct conversation opens here too, pushed over Messages (#6981): its
 * name is the one Messages shows (`conversationTitle`), its way back is to
 * Messages, and its name opens the conversation's own menu
 * (`useConversationMenu`). One New message has just started sends the words
 * written there as it opens (`takeFirstMessage`, #6989), as web's does.
 *
 * A channel's name opens its full menu (#7899, #9141), the one shared model
 * web's header ⋯ and the row's long press read (`useChannelRowMenuModel`),
 * led by Search, which pushes a search inside the conversation (#6993), as
 * web's Search pane. Its details, their own screen pushed over it with its
 * members a row there, are a row in that menu. A message the route names (`message=`), or one a pin or a search
 * hit asks for from a screen over this one (`jump-request.ts`), is gone to
 * by web's rules (`useMessageJump`).
 *
 * Forward in a message's sheet asks only where (#7028), and the message
 * then waits in the composer of the conversation picked: this one, or
 * one pushed over it (`useForward`). A task, event, document or posted
 * minutes sent here with Send in chat waits in the box as a card (#8187).
 *
 * Reply and Edit in the sheet (#6990) put the message in the composer,
 * as web's conversation does: a reply goes with the next send, and an edit
 * saves through the channel's own `edit`. One thing waits at a time, so a
 * reply or an edit gives up a waiting forward, and a forward arriving
 * replaces either.
 */
export function ChannelScreen({
  channelId,
  messageId = null,
  onMessageSettled,
  resume = false,
}: {
  channelId: string;
  /** The message the route names, to go to as the conversation opens. */
  messageId?: string | null;
  /** Takes `message=` off the route once its jump is over. */
  onMessageSettled?: () => void;
  /**
   * Opened by the swipe left on the Chat list (#7155): back at the message
   * the member left at the top of the screen (`useThreadPlace`).
   */
  resume?: boolean;
}) {
  const router = useRouter();
  const { channel, channels } = useScreenChannel(channelId);
  useTapLeft(messageId);
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const direct = channel !== null && isDirectChannel(channel);
  // The one a swipe left on Chat brings back, and one Search lists as
  // recently opened, on focus (`lib/chat/last-channel.ts`).
  useKeepLastChannel(viewerId, channelId, channel !== null && !direct);
  // A direct conversation goes by the name Messages shows it by.
  const backTo = useBackTo();
  const elsewhere = useElsewhere(channelId, backTo);
  const name = channel
    ? direct
      ? conversationTitle(channel, viewerId, byId)
      : channel.name
    : "";
  // What a press on its name opens: the shared menu (#7899), which holds the
  // channel's details and members.
  const menu = useConversationMenu(
    channel ? { ...channel, title: name, direct } : null,
    () => router.push(channelPinnedPath(channelId)),
  );
  const between = channel !== null && isBetweenChapters(channel);
  const own = channel !== null && !direct && !between;
  // Ask with this channel attached (#7997); a direct conversation has no
  // name for the server to read, and one between chapters isn't the
  // chapter's to read, so they have none.
  const askRow = useAskAboutRow("channel", own ? channelId : null);
  const more: MenuEntry[] = channel
    ? [
        {
          label: SIDE_PANE_WORDS.search,
          icon: "search",
          onSelect: () => router.push(channelSearchPath(channelId)),
        },
        ...(askRow ? [askRow] : []),
        ...menu.entries,
      ]
    : menu.entries;
  // A person's face before a direct conversation's name, the channel's #
  // before a channel's, as Messages and the channel list show them.
  const faceOf = useConversationFace();
  const face = channel ? faceOf(channel) : undefined;
  const titleIcon = !channel ? undefined : direct ? (
    // Whose chapter they are at is in the line under it.
    <Face name={name} src={face?.src} tint={face?.tint} size="small" />
  ) : (
    <Symbol name="channel" size="small" tint={color.textMuted} />
  );
  // The channel's next meeting, as one line under its name (#7689, Paul's
  // pick 2026-12-11: no strip of its own). A press opens the meeting.
  const modules = useChapterModules();
  const meeting = useChannelMeeting(channelId, {
    enabled: own && modules.isEnabled("events"),
  });
  const clock = useNowDate();
  const meetingLine = meeting ? channelMeetingTitleLine(meeting, clock) : null;
  // Between chapters, who is in it instead.
  const peopleLine = channel ? whoLine(channel) : null;
  return (
    <AskCardForms>
      <ConversationFrame
        backTo={backTo}
        elsewhere={elsewhere}
        header={
          <TopName
            name={name}
            lead={titleIcon}
            entries={more}
            line={
              meeting && meetingLine
                ? {
                    words: meetingLine,
                    label: CHANNEL_MEETING_WORDS.opens(meeting.name),
                    track: "Channel: its meeting",
                    onPress: () => router.push(eventPath(meeting.id)),
                  }
                : peopleLine
                  ? {
                      words: peopleLine.words,
                      track: "Channel: its people",
                      onPress: peopleLine.opens
                        ? () => router.push(peopleLine.opens!)
                        : undefined,
                    }
                  : null
            }
          />
        }
      >
        {menu.node}
        {channel ? (
          <ConversationPeopleProvider key={channel.id} channel={channel}>
            <Conversation
              channel={channel}
              title={name}
              direct={direct}
              messageId={messageId}
              onMessageSettled={onMessageSettled}
              resume={resume}
            />
          </ConversationPeopleProvider>
        ) : (
          <ChannelMissing channels={channels} channelId={channelId} />
        )}
      </ConversationFrame>
    </AskCardForms>
  );
}

/**
 * Who a conversation between chapters is with, and what a press on that opens:
 * a council's people, or the card of the one other person. Theirs opens
 * nothing once either of you can't read it any more.
 */
function whoLine(
  channel: ScreenChannel,
): { words: string; opens: string | null } | null {
  if (isCouncilRow(channel)) {
    return {
      words: BETWEEN_WORDS.headerLine(
        channel.job,
        channel.officers,
        channel.council_officers,
      ),
      opens: membersPath(channel.id),
    };
  }
  if (!isOutsideRow(channel)) return null;
  const { person, chapter, closed } = channel;
  return {
    words: BETWEEN_WORDS.personLine(person.title, chapter.name),
    opens:
      !closed && person.user_id && chapter.id
        ? otherPersonPath(person.user_id, chapter.id, channel.id)
        : null,
  };
}

/**
 * What the way back names: Messages, or the tab under this screen, read off
 * the stack. Any other screen under it is plain "Back". With no stack to read
 * (a spec), Chat.
 */
function useBackTo(): string | undefined {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const council = useShellLook().access.kind === "council";
  const fromKind = SHELL_WORDS.chat;
  if (!navigation || !route) return fromKind;
  const state = navigation.getState() as
    { type?: string; routes: readonly StackRoute[] } | undefined;
  if (!state || state.type !== "stack") return fromKind;
  const below = screenBelowName(state.routes, route.key);
  if (below === "messages") return MESSAGES_PAGE_WORDS.title;
  // The tabs' route names are their keys in `places.ts`.
  const tab = TAB_KEYS.find((key) => key === below);
  return tab && tabLabel(tab, council);
}

/** The other chats with something new, where Back goes to them. */
function useElsewhere(
  channelId: string,
  backTo: string | undefined,
): WayBack["count"] {
  const { pings, conversations } = useChatTabCounts(channelId);
  const value = pings + conversations;
  return backTo === SHELL_WORDS.chat || backTo === MESSAGES_PAGE_WORDS.title
    ? { value, spoken: TAB_COUNT_WORDS.new(value) }
    : undefined;
}

function Conversation({
  channel,
  title,
  direct,
  messageId,
  onMessageSettled,
  resume,
}: {
  channel: ScreenChannel;
  /** Its name: a channel's own, or a direct conversation's as Messages shows it. */
  title: string;
  direct: boolean;
  messageId: string | null;
  onMessageSettled?: () => void;
  resume: boolean;
}) {
  const between = isBetweenChapters(channel);
  // Its rows wait for who wrote them, so no name or tag changes once drawn.
  const namesComing = useConversationPeople()?.coming === true;
  const focused = useIsFocused();
  const router = useRouter();
  const chat = useChatChannel(channel.id);
  const viewerId = chat.viewerId;
  const people = useRowPeople({
    channelId: channel.id,
    messages: chat.messages,
    viewerId,
  });
  const checks = useConversationChecks({
    open: focused && !chat.isLoading && !chat.unavailable ? channel.id : null,
    messages: chat.messages,
    names: people,
  });
  const {
    retry,
    discard,
    react,
    unreact,
    act: answer,
    reactionError,
    clearReactionError,
    actionError,
    clearActionError,
  } = chat;
  const readerIds = useConversationReaders(channel);
  const scheduleFindTime = useOpenFindTimeSchedule(channel, readerIds);
  // Who moved in lately, as room tiles in the chapter's default channel
  // (Cutover 4.2, #6560): drawn from the house's `joined_at`, never stored.
  const movedIn = useMovedIn(
    (channel as { is_default?: boolean | null }).is_default === true,
  );

  // A reaction the server refused is already rolled back by chat-core; say
  // so once, then clear it so the next refusal is heard too.
  useEffect(() => {
    if (!reactionError) return;
    errorToast({
      line: reactionError,
      track: "channel-screen: reaction error",
    });
    clearReactionError();
  }, [reactionError, clearReactionError]);

  // A vote the server refused is drawn nowhere else (a vote isn't drawn
  // ahead of the server, and the phone gives chat-core no toast): say so
  // once, then clear it, as the reaction's refusal is.
  useEffect(() => {
    if (!actionError) return;
    errorToast({ line: actionError, track: "channel-screen: action error" });
    clearActionError();
  }, [actionError, clearActionError]);

  // The app-wide pill says how this conversation's link is, while it is
  // the screen in front: a screen pushed over it reports its own.
  useReportOpenChatTransport(focused ? chat.connection : null);

  const onUnreadError = useCallback(
    (error: unknown) =>
      errorToast({
        line: failureLine(error, MESSAGE_MENU_WORDS.markUnreadFailed),
      }),
    [],
  );
  const { markRead, markUnread, stamped } = useConversationReadCursor(
    channel.id,
    onUnreadError,
    focused,
  );
  const mark = useConversationOpenMark(channel.id, stamped);

  const { thread, blockState, blockList } = useThreadBlockList(
    chat.messages,
    viewerId,
  );
  const blockNotice = blockListNotice(blockList.status, thread.heldCount);
  const { rows, newestKey, onlyDeletedLoaded, pagingForRow, jump } =
    useConversationRows(chat, thread);
  // Someone who joined after the roster loaded is named above their message.
  useRosterCatchUp([], chat.messages);

  // This phone's pick, the channel's own, or Cozy when it is Always formal.
  // The channel's own flag is read here too, so its first frame is already
  // formal before the locks are copied into the shared store.
  const picked = useChatDensity(channel.id);
  const density = channel.display_locked ? FORMAL_CHAT_DENSITY : picked;

  const isAuditLog = channel.is_audit_log === true;
  const takesAnswers = channelTakesCardAnswers(channel);
  // Posting, replying and reacting here, and what stands where the composer
  // would.
  const { canPost, canReact, held, closedLine, textOnly } = channelWriting({
    channel,
    hold: useComposerHold(channel),
    isCouncil: useIsCouncil(),
  });

  // A thread is pushed over the conversation, which stays mounted under it,
  // so coming back finds the list where it was (#6979). Web's rule for where
  // threads are offered: not a direct conversation, not the audit log. The
  // press-and-hold menu's "Reply in a thread" (#6978) pushes the same.
  const threads = channelAllowsThreads(channel);
  const channelId = channel.id;
  const openThread = useCallback(
    (message: ChatMessage) => router.push(threadPath(channelId, message.id)),
    [router, channelId],
  );

  // What a press and hold on a message offers (#6978), as web's menu does.
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const toggleReaction = useMemo(
    () => reactionToggle(viewerId, react, unreact),
    [viewerId, react, unreact],
  );
  // Each send takes the list to the newest first (`Timeline`'s `follow`).
  const [follow, setFollow] = useState(0);
  // A GIF from the plus, and a forward that landed, go to the newest too.
  const followSend = useCallback(() => setFollow((count) => count + 1), []);
  const { nameFor, isMember, markDeparted } = useRosterLookups();
  // What New message or Send in chat left for this box goes in once chat can
  // send on this phone, and Mention adds to its draft.
  const { setDraftPicks } = chat;
  const mention = useConversationDraft({
    channelId: channel.id,
    viewerId,
    canPost,
    canSend: chat.canSend,
    wordsReady: focused && chat.canSend && chat.draftReady,
    chat,
    setDraftPicks: (picks) => setDraftPicks(() => picks),
    tellFirstMessage: tellAs("channel-screen: line"),
    toast,
  });
  // `@Frapp` from this channel's composer (#4713, #7370): asked, not sent,
  // and drawn here for this member alone under the message newest now.
  const channelAsk = useChannelAsk(channel.id, direct ? null : channel.name);
  const askSend = channelAsk.send;
  const composerAsk = useMemo(
    () => ({
      access: channelAsk.access,
      busy: channelAsk.busy,
      // Asking is sending (#8076): the list goes to the newest, as for a
      // sent message, so the answer lands in view and the list's
      // `maintainVisibleContentPosition` keeps following it as it streams.
      send: askSend
        ? (question: string) => {
            askSend(question, newestKey);
            followSend();
          }
        : undefined,
    }),
    [channelAsk.access, channelAsk.busy, askSend, newestKey, followSend],
  );
  // "Post for everyone here": checked from the turn, then waiting in the
  // box until Send posts it, with what was written going after it.
  const askPostStage = useAskPostStage({
    channelId: channel.id,
    store: channelAsk.store,
    dismiss: channelAsk.dismiss,
  });
  useFailureToast(askPostStage.flow.failure, {
    track: "Post an Ask answer: failed",
    retry: askPostStage.flow.start,
  });
  // The one thing waiting in the box: a reply, an edit, a forward or an
  // answer to post.
  const waits = useComposerTarget({
    messages: chat.messages,
    send: chat.send,
    clearDraft: () => {
      chat.setDraft("");
      chat.setDraftPicks(() => NO_DRAFT_PICKS);
    },
    stage: askPostStage,
    nameFor,
    authorOf: people.authorOf,
    errorToast,
  });
  const { target, isOut, takeReply, giveBack, isWaiting, whileOut } = waits;
  // Forward (#7028): the message waits in the box, where there is one.
  const forward = useForward({
    channelId: channel.id,
    focused,
    canWait: canPost && !between,
    putInBox: waits.replace,
    onLanded: followSend,
  });
  // Scheduling is a write with no outbox: offline, Send later says so.
  const { isOffline } = useConnection();
  // The card from the plus, or one sent here from its own menu, waits in the
  // box until Send (#8187). A reply, edit or forward stages over it.
  const { sendCard: sendWaiting } = chat;
  const waiting = useComposerCard({
    channelId: channel.id,
    viewerId,
    canPost,
    inFront: focused,
    isOffline,
    covered: target !== null,
    nameOf: people.nameOf,
    sendCard: (card, note) => {
      followSend();
      return card.kind === "gif"
        ? checks.send((clientMessageId) =>
            sendWaiting(card, note, clientMessageId),
          )
        : sendWaiting(card, note);
    },
    toasts: { toast, errorToast },
    warningTrack: "channel-screen: answer warning",
    report: (cause, tags) => Sentry.captureException(cause, { tags }),
  });
  const { card: waitingCard, setCard: setWaitingCard } = waiting;
  const composerTarget: ComposerTarget | null =
    target ?? (waitingCard ? { kind: "card", card: waitingCard } : null);
  const stageGif = useCallback(
    (gif: Parameters<typeof gifComposerCard>[0]) => {
      if (isWaiting()) return false;
      setWaitingCard(gifComposerCard(gif));
      return true;
    },
    [isWaiting, setWaitingCard],
  );
  // A GIF goes as the staged reply; one that couldn't queue gives it back.
  const takeGifReply = useCallback(() => {
    const waiting = takeReply();
    return waiting
      ? {
          replyToId: waiting.messageId,
          giveBack: () => giveBack(waiting),
        }
      : null;
  }, [takeReply, giveBack]);
  const { send: forwardSend } = forward;
  const sendForward = useCallback(
    (messageId: string, note: string, mentionPicks: MentionPick[]) =>
      whileOut(forwardSend(messageId, note, mentionPicks)),
    [whileOut, forwardSend],
  );
  // The same read the header's line makes (#7689), from the cache.
  const eventsOn = useChapterModules().isEnabled("events");
  const meeting = useChannelMeeting(channel.id, {
    enabled: !direct && !between && !isAuditLog && eventsOn,
  });
  // The album offer under a burst of the member's own photos (#6462,
  // #6892): a channel's own conversation only. A thread has its own screen
  // and never gets it; a direct conversation, one between chapters and the
  // audit log ask nothing.
  const receipt = useReceipt(channel, viewerId);
  // Shared with web's conversation (`useAlbumOffer`).
  const album = useAlbumOffer({
    channelId: channel.id,
    messages: chat.messages,
    viewerId,
    enabled: !direct && !between && !isAuditLog,
    canKeep: can("channels:manage", permissions),
    toast,
    openAlbum: (albumId) => router.push(albumPath(albumId)),
  });

  const replyStarts = isOut ? null : waits.startReply;
  const messageActions = useMessageActions({
    channelId: channel.id,
    viewerId,
    messages: chat.messages,
    blockState,
    canPost,
    canReply: canPost,
    canManage: between
      ? channel.can_remove === true
      : can("channels:manage", permissions),
    isAuditLog: isAuditLog,
    canReact,
    bubbles: density === "bubbles",
    toggleReaction,
    setPinned: chat.setPinned,
    remove: chat.remove,
    markUnread,
    openThread: threads ? openThread : null,
    forwardTo: isOut || between ? null : forward.forwardTo,
    startReply: replyStarts,
    startEdit: isOut ? null : waits.startEdit,
    channel,
    permissions,
    isMember,
    onNotAMember: markDeparted,
    nameFor,
    flag: chat.flag,
    removePreview: chat.removePreview,
    // An edit open in the composer holds its field, so Mention would land
    // in the draft hidden under it: it waits until the edit closes.
    mention: canPost && !isOut && target?.kind !== "edit" ? mention : null,
    meeting,
    // Closing a card early is a card write: nothing in the audit log or an
    // archived conversation (#5388), as its answers.
    closeCard: isAuditLog || !takesAnswers ? null : chat.closeCard,
  });
  const { openActions, held: isHolding, heldShift, heldStill } = messageActions;

  // What sits behind the messages, from the first frame the skeleton shows
  // (#8028). A task's pill and code paint an opaque fill over it
  // (`OnBackground` says why).
  const background = useConversationBackground(channel);
  // A reply's quote (#8205), each row reading its own parent.
  const quotes = useReplyQuotes<string | number>({
    messages: chat.messages,
    blockState,
    viewerId,
    authorOf: people.authorOf,
  });

  // Going to one message (#6993): the one the route names as the
  // conversation opens, or a pin or a search hit asked for from a screen
  // pushed over this one.
  const consumeNamed = useCallback(
    () => onMessageSettled?.(),
    [onMessageSettled],
  );
  const jumping = useMessageJump({ ...jump, named: messageId, consumeNamed });
  useTapTiming(messageId, jumping, jump.drawnIds);
  // The line floats where a jump's line does, so it waits under one; the
  // timeline's own "N hidden" count says it meanwhile.
  const blockLineShown = blockNotice !== null && jumping.notice === null;
  const [blockLineHeight, setBlockLineHeight] = useState(0);
  const replyTo = canPost ? replyStarts : null;
  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      density,
      ...people,
      nameDrawn: checks.nameDrawn,
      quotes,
      jumpTo: jumping.jumpTo,
      startReply: replyTo,
      openThread: threads ? openThread : null,
      canReact,
      blockState,
      // As web's: a chip joins or leaves a reaction already there, and isn't
      // counted toward the member's frequent emoji (only a pick from the
      // quick row or the picker is, `frapp-ui.md` § Emoji picker).
      toggleReaction,
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => {
        checks.letGo(message.client_message_id);
        void discard(message.client_message_id);
      },
      // Nothing in the audit log or an archived conversation is answered
      // (the server refuses it too, #5388).
      act:
        isAuditLog || !takesAnswers
          ? null
          : (message, actionType, payload) =>
              void answer(message.id, actionType, payload),
      readerIds,
      scheduleFindTime,
      openActions,
    }),
    [
      viewerId,
      density,
      people,
      checks,
      quotes,
      jumping.jumpTo,
      replyTo,
      threads,
      openThread,
      canReact,
      blockState,
      toggleReaction,
      retry,
      discard,
      isAuditLog,
      takesAnswers,
      answer,
      readerIds,
      scheduleFindTime,
      openActions,
    ],
  );

  const mentionTargets = useMentionTargets();
  // Who reacted (#6627): a long-press on a reaction chip opens it.
  const reactors = useReactorsSheet({
    scope: channel.id,
    messages: chat.messages,
    blockState,
    viewerId,
    faceOf: people.faceOf,
  });

  const { loadOlder: pageOlder } = chat;
  const loadOlder = useCallback(() => void pageOlder(), [pageOlder]);

  useJumpRequests(channel.id, jumping.jumpTo, focused);

  // Today's "1 important message" (#4186), over the top of the messages
  // (#7871): rows count as seen only while this screen is in front and the
  // app is open, as today's thread rules.
  const focusedRef = useRef(focused);
  useEffect(() => {
    focusedRef.current = focused;
  }, [focused]);
  const important = useImportantMessages(
    chat.unavailable || between ? null : channel.id,
    chat.isLoading ? undefined : chat.messages,
    {
      isOnScreen: () =>
        focusedRef.current && AppState.currentState === "active",
    },
  );

  // The words go with the people `@` picked and each `+` label as its
  // record's token; the draft's picks are spent with it by the channel.
  // A reply goes with it, out of the box; if the outbox refuses the send and
  // the words go back, the reply does too.
  const { send, edit } = chat;
  const sendDraft = useCallback(
    ({ body, mentionPicks, rolePicks, restoreText }: ComposerSend) => {
      setFollow((count) => count + 1);
      const reply = takeReply();
      void checks
        .send((clientMessageId) =>
          send(body, {
            replyToId: reply?.messageId ?? null,
            mentionPicks: mentionPicks.length > 0 ? mentionPicks : null,
            rolePicks: rolePicks.length > 0 ? rolePicks : null,
            restoreText,
            clientMessageId,
            onRefused: () => checks.letGo(clientMessageId),
          }),
        )
        .then((gone) => {
          if (!gone && reply) giveBack(reply);
        });
    },
    [checks, send, takeReply, giveBack],
  );
  const saveEdit = useCallback(
    (
      messageId: string,
      text: string,
      mentionPicks: MentionPick[],
      rolePicks: MentionRolePick[],
    ) => whileOut(edit(messageId, text, mentionPicks, rolePicks)),
    [edit, whileOut],
  );
  const composerMentions = useComposerMentions(channel.id);
  const sendLater = useComposerSendLater(channel.id, isOffline);
  // The plus's Poll (#7037) opens its form pushed over the conversation.
  const openCreate = useCallback(
    (kind: CreateKind) => router.push(createPath(channel.id, kind)),
    [router, channel.id],
  );
  const { sendGif } = chat;
  const sendGifHere = useCallback<typeof sendGif>(
    (gif, options) =>
      checks.send((clientMessageId) =>
        sendGif(gif, { ...options, clientMessageId }),
      ),
    [checks, sendGif],
  );
  const attachments = useComposerAttach(
    { ...chat, sendGif: sendGifHere },
    channel.id,
    followSend,
    takeGifReply,
    openCreate,
    stageGif,
  );
  const attach = textOnly ? null : attachments;

  if (chat.unavailable) {
    return (
      <InRoom style={styles.unavailable}>
        <View accessibilityRole="alert" style={styles.unavailableWords}>
          <Text style={styles.unavailableTitle}>
            {CHANNEL_UNAVAILABLE_TITLE}
          </Text>
          <Text style={styles.unavailableBody}>{CHANNEL_UNAVAILABLE_BODY}</Text>
        </View>
      </InRoom>
    );
  }

  // Who is typing, under the last message (or the empty line), where their
  // message will land. A one-to-one conversation's header already names the
  // typist, so its row shows the face and dots alone. Between chapters nobody
  // learns that someone has it open.
  const typing = between ? null : (
    <TypingRow
      typingUsers={chat.typingUsers}
      blockState={blockState}
      viewerId={viewerId}
      named={channel.type !== "DM"}
      onTypists={checks.setTypists}
    />
  );

  const body =
    namesComing && !chat.loadError ? (
      <Waiting density={density} />
    ) : rows.length === 0 && thread.heldCount === 0 ? (
      chat.loadError ? (
        <InRoom>
          <ErrorCard
            title={CHANNEL_VIEW_WORDS.failed}
            error={chat.loadError}
            retrying={chat.isReloading}
            onRetry={chat.reload}
          />
        </InRoom>
      ) : chat.isLoading ||
        pagingForRow ||
        (onlyDeletedLoaded && chat.isLoadingOlder) ? (
        <Waiting density={density} />
      ) : (
        <InRoom>
          {/* It scrolls: with the keyboard up, a small phone has less room
              than the picture. */}
          <ScrollView
            style={styles.emptyPlace}
            keyboardShouldPersistTaps="handled"
          >
            <EmptyPlace place={canPost ? "channel" : "quietChannel"} />
          </ScrollView>
          {/* Someone writing the first message still shows. */}
          {typing}
        </InRoom>
      )
    ) : (
      <MentionChipTargetsContext.Provider value={mentionTargets}>
        <SeeReactionsContext.Provider value={reactors.open}>
          <PickReactionContext.Provider value={messageActions.pickReaction}>
            <HeldConversation shift={heldShift} held={heldStill}>
              <Timeline
                channelId={channel.id}
                name={title}
                rows={rows}
                heldCount={blockLineShown ? 0 : thread.heldCount}
                kit={kit}
                held={isHolding}
                mark={mark}
                onMarkRead={markRead}
                // Whether the loaded window reaches the read cursor is read off every
                // loaded message: a deleted one isn't drawn, but it still proves the
                // window reaches back that far.
                hasOlder={chat.hasOlder}
                olderFillsIn={olderFillsIn(chat.hasOlder, chat.messages.length)}
                olderMayHoldCursor={
                  chat.hasOlder && !loadedReachesCursor(chat.messages, mark)
                }
                isLoadingOlder={chat.isLoadingOlder}
                olderError={chat.olderError}
                loadOlder={loadOlder}
                follow={follow}
                landing={jumping.landing}
                keepLanding={jumping.keepLanding}
                jumping={jumping.active}
                endJump={jumping.dismiss}
                resume={resume}
                movedIn={movedIn}
                onVisibleMessages={important.reportVisible}
                dayHidden={
                  jumping.notice !== null ||
                  blockNotice !== null ||
                  (important.total > 0 && important.next !== null)
                }
                noticeRoom={blockLineShown ? blockLineHeight : 0}
                albumOffer={album.offer}
                receipt={receipt}
                typing={typing}
                inFront={focused}
                checks={checks}
              />
            </HeldConversation>
          </PickReactionContext.Provider>
        </SeeReactionsContext.Provider>
      </MentionChipTargetsContext.Provider>
    );

  const signedIn = direct || between ? null : <SignedInCard />;
  // The composer floats over the messages' foot (#7834): the list scrolls
  // under its glass. `over` stands over the words whether or not the member
  // can post now.
  const footWith = (over: ReactNode) =>
    closedLine ? (
      <ComposerRefusal line={closedLine} over={over} />
    ) : held ? (
      <ComposerHeld hold={held} over={over} />
    ) : (
      <Composer
        over={over}
        placeholder={
          direct
            ? COMPOSER_WORDS.personPlaceholder(title)
            : COMPOSER_WORDS.channelPlaceholder(title)
        }
        draft={chat.draft}
        onDraft={chat.setDraft}
        onSend={sendDraft}
        canSend={chat.canSend}
        error={chat.sendError}
        mentions={composerMentions}
        draftPicks={chat.draftPicks}
        onDraftPicksChange={chat.setDraftPicks}
        attach={attach}
        target={composerTarget}
        onCancelTarget={waits.cancel}
        card={{
          // Pressing a made poll, task or event opens its form again,
          // filled, as "Edit poll" with Update (#8187).
          // A sent task, event, document or minutes opens its own screen.
          warn: waiting.warn,
          onEdit: () => {
            if (!waitingCard) return;
            const { kind, recordId } = waitingCard;
            if (!waitingCard.made) {
              if (!recordId) return;
              if (kind === "task") router.push(asRoute(taskPath(recordId)));
              else if (kind === "event") {
                router.push(asRoute(eventPath(recordId)));
              } else if (kind === "document") {
                router.push(asRoute(resourceFilePath(recordId, "chat")));
              } else if (kind === "minutes") {
                router.push(asRoute(minutesArrivalRoute(recordId)));
              }
              return;
            }
            if (kind === "poll" || kind === "event" || kind === "task") {
              openCreate(kind);
            }
          },
          onRemove: () => setWaitingCard(null),
          onSend: waiting.send,
        }}
        onForward={sendForward}
        onSaveEdit={saveEdit}
        // A forward, like a task or a shared card, has no outbox to wait in.
        hold={
          isOffline && target?.kind === "forward"
            ? COMPOSER_WORDS.forwardOffline
            : waiting.hold
        }
        // Tidied only where Frapp Intelligence may read the words: never
        // a direct conversation's (#5826), nor one between chapters.
        dictation={{ key: channel.id, tidy: !direct && !between }}
        ask={between ? null : composerAsk}
        askPost={waits.askPost}
        sendLater={between ? null : sendLater}
      />
    );

  return (
    <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
      <ConversationStage
        backdrop={<ChatBackground background={background} />}
        foot={
          isAuditLog || between ? (
            footWith(signedIn)
          ) : (
            <Scheduled channelId={channel.id}>
              {(line) =>
                footWith(
                  <>
                    {signedIn}
                    {line}
                  </>,
                )
              }
            </Scheduled>
          )
        }
      >
        <OnBackground.Provider value={background !== null}>
          <ChannelAskStage
            stage={channelAsk.send && !between ? askPostStage : null}
          >
            {body}
          </ChannelAskStage>
        </OnBackground.Provider>
        <JumpLine notice={jumping.notice} onDismiss={jumping.dismiss} />
        <BlockListLine
          status={blockList.status}
          heldCount={thread.heldCount}
          onRetry={blockList.retry}
          isRetrying={blockList.isRetrying}
          isPaused={blockList.isPaused}
          hidden={jumping.notice !== null}
          onHeight={setBlockLineHeight}
        />
        <ImportantLine
          strip={important}
          hidden={jumping.notice !== null || blockNotice !== null}
          nameFor={nameFor}
          onJump={(messageId) => {
            important.markSeen([messageId]);
            jumping.jumpTo(messageId);
          }}
        />
      </ConversationStage>
      {messageActions.node}
      {reactors.sheet}
      <MakeAlbumDialog
        channelId={channel.id}
        channelName={channel.name}
        burst={album.making}
        onClose={album.closeDialog}
        onMade={album.onMade}
      />
      {waiting.invite ? <EventInviteSheet {...waiting.invite} /> : null}
    </KeyboardAvoidingArea>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // As tall as the picture, so who is typing sits under it, as on web.
  emptyPlace: { flexGrow: 0 },
  unavailable: {
    justifyContent: "center",
    paddingHorizontal: size.screenInset,
  },
  unavailableWords: { gap: space[1] },
  unavailableTitle: {
    ...text("title"),
    color: color.text,
    textAlign: "center",
  },
  unavailableBody: {
    ...text("body"),
    color: color.textMuted,
    textAlign: "center",
  },
});
