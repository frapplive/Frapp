import { failureLine } from "@repo/hooks/error-copy";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { FORMAL_CHAT_DENSITY } from "@repo/chat-core/density";
import {
  sendFirstMessage,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import { decorateThread } from "@repo/chat-core/grouping";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import {
  replyTarget,
  type ComposerTarget,
  editTargetFor,
} from "@repo/chat-core/composer-target";
import {
  channelAllowsReplies,
  channelAllowsThreads,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import {
  conversationTitle,
  movedInArrivals,
  useAskPostInComposer,
  useAskPostStage,
  resolveAuthorLabel,
  useHouse,
  useConversationOpenMark,
  useConversationReadCursor,
  otherMemberId,
  useMemberDisplayNames,
  useMyPermissions,
  useRosterCatchUp,
  useViewerUserId,
  useComposerSendLater,
  useImportantMessages,
  useComposerHold,
} from "@repo/hooks";
import { type CreateKind, useWaitingCard } from "@repo/hooks/create-drafts";
import {
  composerCardOfflineHold,
  composerCardSendError,
  gifComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import * as Sentry from "@sentry/react-native";
import {
  CHANNEL_MEETING_WORDS,
  channelMeetingTitleLine,
  useChannelMeeting,
} from "@repo/hooks/channel-meeting";
import { useNowDate } from "@repo/hooks/use-now";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useAlbumOffer } from "@repo/hooks/use-photo-burst-offer";
import {
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  can,
  draftWithMention,
  isDirectChannel,
  mentionPickLabel,
  withMentionPick,
  MESSAGES_PAGE_WORDS,
  NO_DRAFT_PICKS,
  SIDE_PANE_WORDS,
  type MentionPick,
  type MentionRolePick,
  MESSAGE_MENU_WORDS,
} from "@repo/validation";
import { postRefusalHint, selectPostCapability } from "@/lib/chat/channel-list";
import { type StackRoute, screenBelowName } from "@/lib/back-target";
import { useChatDensity } from "@/lib/chat/chat-density";
import { useKeepLastChannel } from "@/lib/chat/last-channel";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import { SeeReactionsContext } from "@/lib/chat/see-reactions";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { blockListNotice } from "@repo/chat-core/block-copy";
import { takeStagedCard } from "@repo/chat-core/staged-card";
import { useStagedWords } from "@repo/hooks/use-staged-words";
import { useDocumentChannelReach } from "@repo/hooks/use-documents";
import {
  eventReachNotice,
  sharedEventIdOf,
  useEventChannelReach,
  waitingCardWarn,
} from "@repo/hooks/use-event-reach";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { asRoute } from "@/lib/href";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import {
  albumPath,
  channelPinnedPath,
  channelSearchPath,
  createPath,
  eventPath,
  channelDetailsPath,
  resourceFilePath,
  taskPath,
  threadPath,
  type TabKey,
} from "../shell/places";
import { color, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { Header, TitleMark } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { useAskAboutRow } from "../ask/ask-from";
import { useChapterModules } from "./chapter-modules";
import { EmptyLine, ErrorCard } from "../ui/states";
import { errorToast, tellAs, toast } from "../ui/toast";
import { useConversationBackground } from "@repo/hooks/conversation-background";
import { ChatBackground } from "./chat-background";
import { useConnection } from "@/lib/connection/use-connection";
import { Composer, type ComposerSend } from "./composer";
import { ComposerHeld, ComposerRefusal } from "./composer-box";
import { EventInviteSheet } from "./event-invite-sheet";
import { useComposerAttach } from "./composer-attach";
import { useComposerMentions } from "./composer-mentions";
import { ScheduledLine } from "./scheduled";
import { useConversationMenu } from "./conversation-menu";
import { useForward } from "./use-forward";
import { minutesArrivalRoute } from "../resources/open-file";
import { ChannelAskStage, useChannelAsk } from "../ask/ask-in-channel";
import { useJumpRequests } from "./jump-request";
import { useMessageActions } from "./message-actions";
import { useRosterLookups } from "./roster-lookups";
import { TypingRow } from "./typing-row";
import { useMessageJump } from "./message-jump";
import type { RowKit } from "./message-row";
import { useReaderCount } from "./reader-count";
import { OverBackgroundContext } from "./over-background";
import { useReactorsSheet } from "./reactors-sheet";
import { reactionToggle, useMentionTargets, useRowPeople } from "./row-people";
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
import { SignedInCard } from "../onboarding/welcome-back/signed-in-card";
import { JumpLine, Timeline } from "./timeline";

/**
 * What this screen stages itself: a reply or an edit. A forward is
 * `useForward`'s.
 */
type StagedHere = Extract<ComposerTarget, { kind: "reply" | "edit" }>;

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
 * backgrounds in the new look). The messages scroll under the glass header
 * and composer (#7834), so it runs under both, behind the messages wherever
 * they are.
 *
 * A direct conversation opens here too, pushed over Messages (#6981): its
 * name is the one Messages shows (`conversationTitle`), its way back is to
 * Messages, and its header has the conversation's own three dots
 * (`useConversationMenu`). One New message has just started sends the words
 * written there as it opens (`takeFirstMessage`, #6989), as web's does.
 *
 * A channel's title is the door to its details, their own screen pushed
 * over it (#7899; `channelDetailsPath`), with its members a row there, as
 * iMessage, WhatsApp and Slack open a conversation's info from its name
 * (Paul's pick; web opens its Details pane from the same title). A direct
 * conversation's title opens nothing, as web offers it no Members. The
 * title's right chevron says it is a door (#6993, as Discord marks it).
 *
 * The header's search pushes a search inside the conversation (#6993), as
 * web's Search pane, and its More is the conversation's full menu
 * (#7899), the one shared model web's header ⋯ and the row's long press
 * read (`useChannelRowMenuModel`). A message the route names (`message=`), or one a pin or a search
 * hit asks for from a screen over this one (`jump-request.ts`), is gone to
 * by web's rules (`useMessageJump`).
 *
 * Forward in a message's sheet asks only where (#7028), and the message
 * then waits above the composer of the conversation picked: this one, or
 * one pushed over it (`useForward`). A task, event, document or posted
 * minutes sent here with Send in chat waits in the box as a card (#8187).
 *
 * Reply and Edit in the sheet (#6990) stage the message above the composer,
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
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const { byId } = names;
  const direct = channel !== null && isDirectChannel(channel);
  // The channel the next launch opens (#7153), and one Search lists as
  // recently opened, on focus (`lib/chat/last-channel.ts`).
  useKeepLastChannel(viewerId, channelId, channel !== null && !direct);
  // A direct conversation goes by the name Messages shows it by.
  const backTo = useBackTo(direct);
  const name = channel
    ? direct
      ? conversationTitle(channel, viewerId, byId)
      : channel.name
    : "";
  // The conversation's three dots: the shared menu (#7899).
  const menu = useConversationMenu(
    channel ? { ...channel, title: name, direct } : null,
    () => router.push(channelPinnedPath(channelId)),
  );
  const hasMembers = channel !== null && !direct;
  // The menu leads with Search: the header has one button on each side
  // (Paul's pick, 2026-12-14, "one round ··· on the right").
  // Ask with this channel attached (#7997); a direct conversation has no
  // name for the server to read, so it has none.
  const askRow = useAskAboutRow(
    "channel",
    channel && !direct ? channelId : null,
  );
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
  const other = channel && direct ? otherMemberId(channel, viewerId) : null;
  const titleIcon = !channel ? undefined : direct ? (
    <Face
      name={name}
      src={other ? names.avatarFor(other) : null}
      tint={other ? names.avatarTintFor(other) : null}
      size="medium"
    />
  ) : (
    <TitleMark symbol="channel" />
  );
  // The channel's next meeting, as one line under its name (#7689, Paul's
  // pick 2026-12-11: no strip under the header). A press opens the meeting.
  const modules = useChapterModules();
  const meeting = useChannelMeeting(channelId, {
    enabled: hasMembers && modules.isEnabled("events"),
  });
  const clock = useNowDate();
  const meetingLine = meeting ? channelMeetingTitleLine(meeting, clock) : null;
  return (
    <ConversationFrame
      header={
        <Header
          floating
          lead="back"
          backTo={backTo}
          title={name}
          thing={name || undefined}
          titleIcon={titleIcon}
          more={more}
          onTitle={
            hasMembers
              ? () => router.push(channelDetailsPath(channelId))
              : undefined
          }
          // Web's name for the same door, its three dots (#7038).
          titleLabel={SIDE_PANE_WORDS.detailsOf(`# ${name}`)}
          titleCue="open"
          titleLine={meetingLine ?? undefined}
          onTitleLine={
            meeting ? () => router.push(eventPath(meeting.id)) : undefined
          }
          titleLineLabel={
            meeting ? CHANNEL_MEETING_WORDS.opens(meeting.name) : undefined
          }
        />
      }
    >
      {menu.node}
      {channel ? (
        <Conversation
          key={channel.id}
          channel={channel}
          title={name}
          direct={direct}
          messageId={messageId}
          onMessageSettled={onMessageSettled}
          resume={resume}
        />
      ) : (
        <ChannelMissing channels={channels} channelId={channelId} />
      )}
    </ConversationFrame>
  );
}

/**
 * What the way back names: the tab under this screen, read off the stack,
 * since a link tapped in a message replaces the conversation in front and
 * can open a direct one over Chat or a channel over Messages. Chat's list is
 * "Channels" and Messages' is "Messages"; any other screen under it is
 * plain "Back". With no stack to read (a spec), the tab its kind opens
 * from.
 */
function useBackTo(direct: boolean): string | undefined {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const fromKind = direct ? MESSAGES_PAGE_WORDS.title : CHANNEL_LIST_WORDS.list;
  if (!navigation || !route) return fromKind;
  const state = navigation.getState() as
    { type?: string; routes: readonly StackRoute[] } | undefined;
  if (!state || state.type !== "stack") return fromKind;
  const below = screenBelowName(state.routes, route.key);
  // The tabs' route names are their keys in `places.ts`.
  const tab = below as TabKey | null;
  if (tab === "messages") return MESSAGES_PAGE_WORDS.title;
  if (tab === "chat") return CHANNEL_LIST_WORDS.list;
  return undefined;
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
  const focused = useIsFocused();
  const router = useRouter();
  const chat = useChatChannel(channel.id);
  const viewerId = chat.viewerId;
  const people = useRowPeople({
    channelId: channel.id,
    messages: chat.messages,
    viewerId,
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
  // Who can read the conversation, for a poll's "24 of 47 voted".
  const memberCount = useReaderCount(channel);
  // Who moved in lately, as room tiles in the chapter's default channel
  // (Cutover 4.2, #6560): drawn from the house's `joined_at`, never stored.
  const isDefault =
    (channel as { is_default?: boolean | null }).is_default === true;
  const house = useHouse({ enabled: isDefault });
  const movedIn = useMemo(
    () =>
      isDefault && house.data ? movedInArrivals(house.data.members) : undefined,
    [isDefault, house.data],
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
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);
  // Someone who joined after the roster loaded is named above their message.
  useRosterCatchUp([], chat.messages);

  // This phone's pick, the channel's own, or Cozy when it is Always formal.
  // The channel's own flag is read here too, so its first frame is already
  // formal before the locks are copied into the shared store.
  const picked = useChatDensity(channel.id);
  const density = channel.display_locked ? FORMAL_CHAT_DENSITY : picked;

  const capability = selectPostCapability(channel);
  const takesAnswers = capability.takesCardAnswers;
  const refusal = capability.isAuditLog
    ? AUDIT_LOG_COMPOSER_NOTE
    : postRefusalHint(capability);
  // Timed out or muted here (#8299): the composer gives way to a box that
  // says so, and posting, replying and reacting go with it, as on web. A DM
  // is never held.
  const held = useComposerHold(channel);
  // As on web: where the member can't post they can't react either.
  const canReact = !refusal && !held;
  const canPost = capability.isAuditLog
    ? false
    : !held && (channel.can_post ?? !channel.is_read_only);

  // A thread is pushed over the conversation, which stays mounted under it,
  // so coming back finds the list where it was (#6979). Web's rule for where
  // threads are offered: not a direct conversation, not the audit log. The
  // press-and-hold sheet's "Reply in a thread" (#6978) pushes the same.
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
  // Forward (#7028): a message waits above the composer, where there is one.
  const forward = useForward({
    channelId: channel.id,
    focused,
    canWait: !refusal,
    onLanded: followSend,
  });
  // Reply and Edit (#6990): what waits above the composer, besides a
  // forward. A forward arriving takes the strip.
  const [staged, setStaged] = useState<StagedHere | null>(null);
  const forwardWaiting = forward.target;
  const [forwardSeen, setForwardSeen] = useState(forwardWaiting);
  if (forwardWaiting !== forwardSeen) {
    setForwardSeen(forwardWaiting);
    if (forwardWaiting) setStaged(null);
  }
  const { nameFor, isMember, markDeparted } = useRosterLookups();
  // Mention (#7590): `@Name ` at the end of the draft, with the member as
  // its pick, the body the `@` list would have written.
  const { draft: mentionDraft, setDraft: setMentionDraft } = chat;
  const { setDraftPicks } = chat;
  const mention = useCallback(
    (message: ChatMessage, name: string) => {
      const next = draftWithMention(mentionDraft, name);
      if (next === null || !message.sender_id) return;
      setMentionDraft(next);
      const pick = {
        user_id: message.sender_id,
        label: mentionPickLabel(name),
      };
      setDraftPicks((held) => ({
        ...held,
        people: withMentionPick(held.people, pick),
      }));
    },
    [mentionDraft, setMentionDraft, setDraftPicks],
  );
  const { cancel: cancelForward } = forward;
  // `@Frapp` from this channel's composer (#4713, #7370): asked, not sent,
  // and drawn here for this member alone under the message newest now.
  const channelAsk = useChannelAsk(
    channel.id,
    isDirectChannel(channel) ? null : channel.name,
  );
  const newestKey = rows.at(-1)?.row.message.client_message_id ?? null;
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
  // strip (over a reply, an edit or a forward, which it takes the place
  // of) until Send posts it, with what was written going after it.
  const askPostStage = useAskPostStage({
    channelId: channel.id,
    store: channelAsk.store,
    dismiss: channelAsk.dismiss,
  });
  useFailureToast(askPostStage.flow.failure, {
    track: "Post an Ask answer: failed",
    retry: askPostStage.flow.start,
  });
  const [askTarget, setAskTarget] = useState<ComposerTarget | null>(null);
  const {
    send: sendNote,
    setDraft: setNoteDraft,
    setDraftPicks: setNotePicks,
  } = chat;
  const { askPost, cancel: cancelAskPost } = useAskPostInComposer({
    stage: askPostStage,
    target: askTarget,
    setTarget: setAskTarget,
    // Its own message: no photo the strip hid goes with it, and the box
    // empties (`clearDraft`) only once the answer has posted.
    sendNote: (note, mentionPicks) =>
      void sendNote(note, { mentionPicks, keepDraft: true }).catch(
        (error: unknown) =>
          errorToast({ line: failureLine(error, COMPOSER_WORDS.sendFailed) }),
      ),
    clearDraft: () => {
      setNoteDraft("");
      setNotePicks(() => NO_DRAFT_PICKS);
    },
  });
  const [askSeen, setAskSeen] = useState(askTarget);
  if (askTarget !== askSeen) {
    setAskSeen(askTarget);
    if (askTarget) setStaged(null);
  }
  // The answer arriving in the strip takes it from a forward waiting, and a
  // forward arriving takes it from the answer: each only as it arrives.
  const askWas = useRef(askTarget);
  useEffect(() => {
    const was = askWas.current;
    askWas.current = askTarget;
    if (askTarget && !was) cancelForward();
  }, [askTarget, cancelForward]);
  const forwardWas = useRef(forwardWaiting);
  useEffect(() => {
    const was = forwardWas.current;
    forwardWas.current = forwardWaiting;
    if (forwardWaiting && forwardWaiting !== was) cancelAskPost();
  }, [forwardWaiting, cancelAskPost]);
  const startReply = useCallback(
    (message: ChatMessage) => {
      cancelAskPost();
      cancelForward();
      setStaged(
        replyTarget(
          message,
          resolveAuthorLabel(message, nameFor, null),
          people.authorOf(message),
        ),
      );
    },
    [cancelAskPost, cancelForward, nameFor, people],
  );
  const startEdit = useCallback(
    (message: ChatMessage) => {
      cancelAskPost();
      cancelForward();
      setStaged(editTargetFor(message));
    },
    [cancelAskPost, cancelForward],
  );
  // A staged message deleted underneath it takes the strip with it.
  const stagedGone =
    staged !== null &&
    chat.messages.some(
      (message) => message.id === staged.messageId && message.is_deleted,
    );
  if (stagedGone) setStaged(null);
  const target = askTarget ?? forward.target ?? staged;
  // The card from the plus waits in the box until Send (#8187), kept per
  // conversation like a draft. A reply, edit or forward stages over it.
  const [waitingCard, setWaitingCard] = useWaitingCard<ComposerCard>(
    viewerId,
    channel.id,
  );
  // A task, event or document sent here from its own menu (#8187, Send in
  // chat): picked there, it waits in this box as a card, taken as this
  // conversation comes to the front (`staged-card`), as a forward is.
  // Where the member can't post it says so.
  const waitWithCard = (card: ComposerCard) => {
    if (!canPost) {
      errorToast({ line: COMPOSER_CARD_WORDS.unavailable });
      return;
    }
    setWaitingCard(card);
  };
  const takeCard = useRef(waitWithCard);
  useEffect(() => {
    takeCard.current = waitWithCard;
  });
  useEffect(() => {
    if (!focused) return;
    const card = takeStagedCard(channel.id);
    if (card) takeCard.current(card);
  }, [channel.id, focused]);
  // A document's "2 of 30 here can't open this": sending it never changes
  // who can, so the box says so before Send.
  const reach = useDocumentChannelReach(
    waitingCard?.kind === "document" ? waitingCard.recordId : null,
    channel.id,
  ).data;
  // An event's "Zach isn't invited, so it shows as a private event." (#8279),
  // with Invite for a sender who may add them.
  const sharedEventId = sharedEventIdOf(waitingCard);
  const eventReach = useEventChannelReach(sharedEventId, channel.id).data;
  const nameOfMember = (id: string) => people.nameOf?.(id) ?? "";
  const eventNotice = eventReachNotice(eventReach, nameOfMember);
  const [inviting, setInviting] = useState(false);
  const cardWarn = waitingCardWarn({
    card: waitingCard,
    event: eventNotice,
    document: reach,
    onInvite: () => setInviting(true),
  });
  const composerTarget: ComposerTarget | null =
    target ?? (waitingCard ? { kind: "card", card: waitingCard } : null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);
  const stageGif = useCallback(
    (gif: Parameters<typeof gifComposerCard>[0]) => {
      if (targetRef.current) return false;
      setWaitingCard(gifComposerCard(gif));
      return true;
    },
    [setWaitingCard],
  );
  // The reply a send carries, which is the message the member answered
  // (#8205), and the strip it closes.
  const stagedRef = useRef(staged);
  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);
  const takeReply = useCallback((): StagedHere | null => {
    const waiting = stagedRef.current;
    if (waiting?.kind !== "reply") return null;
    stagedRef.current = null;
    setStaged(null);
    return waiting;
  }, []);
  // A GIF goes as the staged reply; one that couldn't queue gives it back.
  const takeGifReply = useCallback(() => {
    const waiting = takeReply();
    return waiting
      ? {
          replyToId: waiting.messageId,
          giveBack: () => setStaged((now) => now ?? waiting),
        }
      : null;
  }, [takeReply]);
  // While a forward or an edit is on its way, its strip waits for the
  // answer: nothing else can be staged over it, so a remove never looks
  // like a cancel the request didn't hear, and its answer lands on its own
  // strip.
  const [out, setOut] = useState(0);
  const whileOut = useCallback(<T,>(work: Promise<T>) => {
    setOut((count) => count + 1);
    return work.finally(() => setOut((count) => count - 1));
  }, []);
  const { send: forwardSend } = forward;
  const sendForward = useCallback(
    (messageId: string, note: string, mentionPicks: MentionPick[]) =>
      whileOut(forwardSend(messageId, note, mentionPicks)),
    [whileOut, forwardSend],
  );
  // The same read the header's line makes (#7689), from the cache.
  const eventsOn = useChapterModules().isEnabled("events");
  const meeting = useChannelMeeting(channel.id, {
    enabled: !direct && !capability.isAuditLog && eventsOn,
  });
  // The album offer under a burst of the member's own photos (#6462,
  // #6892): a channel's own conversation only. A thread has its own screen
  // and never gets it; a direct conversation and the audit log ask nothing.
  // Shared with web's conversation (`useAlbumOffer`).
  const album = useAlbumOffer({
    channelId: channel.id,
    messages: chat.messages,
    viewerId,
    enabled: !direct && !capability.isAuditLog,
    canKeep: can("channels:manage", permissions),
    toast,
    openAlbum: (albumId) => router.push(albumPath(albumId)),
  });

  // Who may reply, said once for the long-press sheet and the photo viewer.
  const allowsReplies = channelAllowsReplies({
    can_post: canPost,
    is_read_only: channel.is_read_only,
  });
  const replyStarts = out > 0 ? null : startReply;
  const messageActions = useMessageActions({
    channelId: channel.id,
    viewerId,
    messages: chat.messages,
    blockState,
    canPost,
    canReply: allowsReplies,
    canManage: can("channels:manage", permissions),
    isAuditLog: capability.isAuditLog,
    canReact,
    toggleReaction,
    setPinned: chat.setPinned,
    remove: chat.remove,
    markUnread,
    openThread: threads ? openThread : null,
    forwardTo: out > 0 ? null : forward.forwardTo,
    startReply: replyStarts,
    startEdit: out > 0 ? null : startEdit,
    channel,
    permissions,
    isMember,
    onNotAMember: markDeparted,
    nameFor,
    flag: chat.flag,
    removePreview: chat.removePreview,
    // An edit open in the composer holds its field, so Mention would land
    // in the draft hidden under it: it waits until the edit closes.
    mention: canPost && out === 0 && staged?.kind !== "edit" ? mention : null,
    meeting,
    // Closing a card early is a card write: nothing in the audit log or an
    // archived conversation (#5388), as its answers.
    closeCard: capability.isAuditLog || !takesAnswers ? null : chat.closeCard,
  });
  const { openActions, heldId } = messageActions;

  // What sits behind the messages, from the first frame the skeleton shows
  // (#8028). A task's pill and code paint an opaque fill over it
  // (`OverBackgroundContext` says why).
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
  // pushed over this one. The live read of who is signed in, as web's
  // waits for: until it answers, the rows may be the screenful kept from
  // the last visit.
  const liveViewerId = useViewerUserId();
  const { loadOlder: pageOlder, loadNewer } = chat;
  const drawnIds = useMemo(
    () => new Set(thread.rows.map((row) => row.message.id)),
    [thread.rows],
  );
  const consumeNamed = useCallback(
    () => onMessageSettled?.(),
    [onMessageSettled],
  );
  const jumping = useMessageJump({
    named: messageId,
    ready: liveViewerId !== null && !chat.isCatchingUp,
    messages: chat.messages,
    drawnIds,
    isLoading: chat.isLoading,
    // Only a conversation with nothing to show: rows are still gone to when
    // a later read of them failed.
    loadError: Boolean(chat.loadError) && chat.messages.length === 0,
    hasOlder: chat.hasOlder,
    isLoadingOlder: chat.isLoadingOlder,
    olderError: chat.olderError,
    loadOlder: pageOlder,
    loadNewer,
    consumeNamed,
  });
  // The line floats where a jump's line does, so it waits under one; the
  // timeline's own "N hidden" count says it meanwhile.
  const blockLineShown = blockNotice !== null && jumping.notice === null;
  const replyTo = allowsReplies ? replyStarts : null;
  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      density,
      ...people,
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
      discard: (message) => void discard(message.client_message_id),
      // Nothing in the audit log or an archived conversation is answered
      // (the server refuses it too, #5388).
      act:
        capability.isAuditLog || !takesAnswers
          ? null
          : (message, actionType, payload) =>
              void answer(message.id, actionType, payload),
      memberCount,
      openActions,
      heldId,
    }),
    [
      viewerId,
      density,
      people,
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
      capability.isAuditLog,
      takesAnswers,
      answer,
      memberCount,
      openActions,
      heldId,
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
    chat.unavailable ? null : channel.id,
    chat.isLoading ? undefined : chat.messages,
    {
      isOnScreen: () =>
        focusedRef.current && AppState.currentState === "active",
    },
  );

  // A loaded window whose every message was deleted draws no rows, so no
  // list is there to reach its end and ask for older ones: ask here, page by
  // page, until a message to draw arrives or the history runs out, as
  // today's thread does.
  const onlyDeletedLoaded =
    rows.length === 0 && thread.heldCount === 0 && chat.messages.length > 0;
  const pagingOn =
    onlyDeletedLoaded &&
    chat.hasOlder &&
    !chat.isLoadingOlder &&
    !chat.olderError;
  useEffect(() => {
    if (pagingOn) loadOlder();
  }, [pagingOn, loadOlder]);

  // The words go with the people `@` picked and each `+` label as its
  // record's token; the draft's picks are spent with it by the channel.
  // A staged reply goes with it and its strip closes; if the outbox
  // refuses the send, the reply goes back up with the words.
  const { send, edit } = chat;
  const sendDraft = useCallback(
    ({ body, mentionPicks, rolePicks, restoreText }: ComposerSend) => {
      setFollow((count) => count + 1);
      const reply = takeReply();
      void send(body, {
        replyToId: reply?.messageId ?? null,
        mentionPicks: mentionPicks.length > 0 ? mentionPicks : null,
        rolePicks: rolePicks.length > 0 ? rolePicks : null,
        restoreText,
      }).then((queued) => {
        if (!queued && reply) {
          setStaged((now) => now ?? reply);
        }
      });
    },
    [send, takeReply],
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
  const cancelTarget = useCallback(() => {
    if (askTarget) cancelAskPost();
    else if (forward.target) forward.cancel();
    else setStaged(null);
  }, [askTarget, cancelAskPost, forward]);
  // The words New message was sent with: this conversation's first send,
  // or its next, through the same outbox as any other. They weren't written
  // in this composer, so a draft waiting in it is left alone. Taken once
  // chat can send on this phone (the viewer resolved), and only by the
  // member who wrote them. If they can't be queued they stay New message's
  // kept draft, and go into this composer too when it is empty
  // (`sendFirstMessage`, #7064).
  const canSend = chat.canSend;
  const { draft, draftReady, setDraft } = chat;
  const draftNow = useRef(draft);
  useEffect(() => {
    draftNow.current = draft;
  }, [draft]);
  useEffect(() => {
    if (!canSend) return;
    const first = takeFirstMessage(channelId, viewerId);
    if (!first) return;
    void sendFirstMessage(first, {
      send,
      composerEmpty: () => !draftNow.current.trim(),
      putInComposer: setDraft,
      toast: tellAs("channel-screen: line"),
    });
  }, [channelId, canSend, viewerId, send, setDraft]);
  useStagedWords(channelId, focused && canSend && draftReady, {
    canPost,
    draft: () => draftNow.current,
    setDraft,
    refuse: () => toast({ line: COMPOSER_CARD_WORDS.unavailable }),
  });
  const composerMentions = useComposerMentions(channel.id);
  // Scheduling is a write with no outbox: offline, Send later says so.
  const { isOffline } = useConnection();
  const sendLater = useComposerSendLater(channel.id, isOffline);
  // The plus's Poll (#7037) opens its form pushed over the conversation.
  const openCreate = useCallback(
    (kind: CreateKind) => router.push(createPath(channel.id, kind)),
    [router, channel.id],
  );
  const attach = useComposerAttach(
    chat,
    channel.id,
    followSend,
    takeGifReply,
    openCreate,
    stageGif,
  );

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
  // typist, so its row shows the face and dots alone.
  const typing = (
    <TypingRow
      typingUsers={chat.typingUsers}
      blockState={blockState}
      viewerId={viewerId}
      named={channel.type !== "DM"}
    />
  );

  const body =
    rows.length === 0 && thread.heldCount === 0 ? (
      chat.loadError ? (
        <InRoom style={styles.inset}>
          <ErrorCard
            title={CHANNEL_VIEW_WORDS.failed}
            error={chat.loadError}
            retrying={chat.isReloading}
            onRetry={chat.reload}
          />
        </InRoom>
      ) : chat.isLoading ||
        pagingOn ||
        (onlyDeletedLoaded && chat.isLoadingOlder) ? (
        <Waiting density={density} />
      ) : (
        <InRoom style={styles.emptyRoom}>
          <EmptyLine line={CHANNEL_VIEW_WORDS.empty} />
          {/* Someone writing the first message still shows. */}
          {typing}
        </InRoom>
      )
    ) : (
      <MentionChipTargetsContext.Provider value={mentionTargets}>
        <SeeReactionsContext.Provider value={reactors.open}>
          <PickReactionContext.Provider value={messageActions.pickReaction}>
            <Timeline
              channelId={channel.id}
              name={title}
              rows={rows}
              heldCount={blockLineShown ? 0 : thread.heldCount}
              kit={kit}
              mark={mark}
              onMarkRead={markRead}
              // Whether the loaded window reaches the read cursor is read off every
              // loaded message: a deleted one isn't drawn, but it still proves the
              // window reaches back that far.
              hasOlder={chat.hasOlder}
              olderMayHoldCursor={
                chat.hasOlder && !loadedReachesCursor(chat.messages, mark)
              }
              isLoadingOlder={chat.isLoadingOlder}
              olderError={chat.olderError}
              loadOlder={loadOlder}
              follow={follow}
              landing={jumping.landing}
              jumping={jumping.active}
              resume={resume}
              movedIn={movedIn}
              onVisibleMessages={important.reportVisible}
              dayHidden={
                jumping.notice !== null ||
                blockNotice !== null ||
                (important.total > 0 && important.next !== null)
              }
              albumOffer={album.offer}
              typing={typing}
            />
          </PickReactionContext.Provider>
        </SeeReactionsContext.Provider>
      </MentionChipTargetsContext.Provider>
    );

  // The composer floats over the messages' foot (#7834): the list scrolls
  // under its glass.
  const foot = (
    <>
      {/* What the member scheduled here, over the box, even where they
          can't post now, so it can still be changed (R15Messages). */}
      {capability.isAuditLog ? null : <ScheduledLine channelId={channel.id} />}
      {refusal ? (
        // The composer keeps itself clear of the home bar (#7626); the
        // line in its place does the same.
        <ComposerRefusal line={refusal} />
      ) : held ? (
        <ComposerHeld hold={held} />
      ) : (
        <Composer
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
          onCancelTarget={cancelTarget}
          card={{
            // Pressing a made poll, task or event opens its form again,
            // filled, as "Edit poll" with Update (#8187).
            // A sent task, event, document or minutes opens its own screen.
            warn: cardWarn,
            onEdit: () => {
              if (!waitingCard) return;
              const { kind, recordId } = waitingCard;
              if (!waitingCard.made) {
                if (!recordId) return;
                if (kind === "task") router.push(asRoute(taskPath(recordId)));
                else if (kind === "event") {
                  router.push(asRoute(eventPath(recordId)));
                } else if (kind === "document") {
                  router.push(asRoute(resourceFilePath(recordId)));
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
            onSend: async (note, mentionPicks) => {
              if (!waitingCard) return;
              const answer = await chat.sendCard(waitingCard, {
                content: note,
                mentionPicks,
              });
              if (!answer.ok) {
                // An outbox refusal's cause goes to error reporting, as the
                // poll form's did.
                if ("cause" in answer && answer.cause) {
                  Sentry.captureException(answer.cause, {
                    tags: { chat_send: "composer_card" },
                  });
                }
                throw composerCardSendError(answer);
              }
              if ("warning" in answer && answer.warning) {
                toast({
                  line: answer.warning,
                  track: "channel-screen: answer warning",
                  lasting: true,
                });
              }
              setWaitingCard(null);
            },
          }}
          onForward={sendForward}
          onSaveEdit={saveEdit}
          // A task, event or shared card has no outbox to wait in.
          hold={
            forward.hold ??
            (isOffline && !target && waitingCard
              ? composerCardOfflineHold(waitingCard)
              : null)
          }
          // Tidied only where Frapp Intelligence may read the words: never
          // a direct conversation's (#5826).
          dictation={{ key: channel.id, tidy: !direct }}
          ask={composerAsk}
          askPost={askPost}
          sendLater={sendLater}
        />
      )}
    </>
  );

  return (
    <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
      <ConversationStage
        backdrop={<ChatBackground background={background} />}
        foot={foot}
      >
        <OverBackgroundContext.Provider value={background !== null}>
          <ChannelAskStage stage={channelAsk.send ? askPostStage : null}>
            {body}
          </ChannelAskStage>
        </OverBackgroundContext.Provider>
        <JumpLine notice={jumping.notice} onDismiss={jumping.dismiss} />
        <BlockListLine
          status={blockList.status}
          heldCount={thread.heldCount}
          onRetry={blockList.retry}
          isRetrying={blockList.isRetrying}
          isPaused={blockList.isPaused}
          hidden={jumping.notice !== null}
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
        {/* Once, after Welcome back on a new phone (#6564). */}
        <SignedInCard
          hidden={
            jumping.notice !== null ||
            blockNotice !== null ||
            (important.total > 0 && important.next !== null)
          }
        />
      </ConversationStage>
      {messageActions.node}
      {reactors.sheet}
      <MakeAlbumDialog
        channelId={channel.id}
        burst={album.making}
        onClose={album.closeDialog}
        onMade={album.onMade}
      />
      {sharedEventId && eventReach ? (
        <EventInviteSheet
          open={inviting && eventNotice !== null}
          onClose={() => setInviting(false)}
          eventId={sharedEventId}
          eventName={waitingCard?.face.title ?? ""}
          reach={eventReach}
          nameOf={nameOfMember}
        />
      ) : null}
    </KeyboardAvoidingArea>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  inset: { paddingHorizontal: size.screenInset },
  // The empty line at the top, who is typing over the composer.
  emptyRoom: { justifyContent: "space-between" },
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
