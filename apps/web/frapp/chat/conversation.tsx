"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { slashRunOutcome } from "@repo/chat-core/slash-step";
import { channelWriting } from "@repo/chat-core/channel-writing";
import {
  reactionChipsComing,
  visibleReactions,
  withForwardedMasked,
} from "@repo/chat-core/blocks";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { setChannelLocked } from "@repo/chat-core/density";
import type { ForwardTarget } from "@repo/chat-core/forward";
import { copyableText } from "@repo/chat-core/message-actions";
import { stageForward } from "@repo/chat-core/staged-forward";
import { chatMessagesKey, type ChatMessage } from "@repo/chat-core/types";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { olderFillsIn } from "@repo/chat-core/history";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAskPostStage,
  useChannelMembers,
  useConversationReaders,
  useMemberDisplayNames,
  useMyPermissions,
  useRosterCatchUp,
  useImportantMessages,
  conversationTitle,
  otherMemberId,
  useComposerSendLater,
  useCategories,
  sidebarUnreadCounts,
  useComposerHold,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  ConversationPeopleProvider,
  useSharedPeople,
} from "@repo/hooks/conversation-people";
import { onFirstTry, useFirstHold } from "@repo/hooks/first-try";
import {
  isCouncilRow,
  isOutsideRow,
  useAllUnread,
} from "@repo/hooks/shared-conversations";
import { useIsCouncil } from "@repo/hooks/tenant-kind";
import {
  useChannelMeeting,
  useMessageToAgenda,
} from "@repo/hooks/channel-meeting";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  type ForwardDestination,
} from "@repo/hooks/forward-destinations";
import { useChannelPass } from "@repo/hooks/channel-pass";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import { useWaitingForward } from "@repo/hooks/use-waiting-forward";
import { useAlbumOffer } from "@repo/hooks/use-photo-burst-offer";
import {
  allowsThreads,
  can,
  channelTakesCardAnswers,
  isDirectChannel,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  documentWebHref,
  eventWebHref,
  isBetweenChapters,
  minutesWebHref,
  NO_DRAFT_PICKS,
  SLASH_WORDS,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatDensity } from "@/lib/chat/chat-density";
import { sendingFiles } from "@/lib/chat/sending-files";
import { boxOf } from "@/lib/chat/staged-files";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { blockListNotice } from "@repo/chat-core/block-copy";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { chatAddress } from "../shell/open-channel";
import { useChannelRowMenus } from "../shell/channel-menu";
import { albumAddress } from "../shell/pages";
import { ConversationSkeleton } from "@repo/ui/web/conversation-skeleton";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { OnBackground } from "@repo/ui/web/message-words";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import type { MenuEntry } from "@repo/ui/web/menu";
import { cn } from "../ui/cn";
import { Pane } from "../ui/pane";
import { PaneFrameContext, usePaneFrame } from "../ui/pane-frame";
import { ErrorCard } from "@repo/ui/web/error-card";
import { errorToast, tellAs, toast } from "@repo/ui/web/toast";
import { MakeAlbumDialog } from "./album-offer";
import { useChapterModules } from "./chapter-modules";
import { useConversationBackground } from "@repo/hooks/conversation-background";
import { ChatBackground } from "@repo/ui/web/chat-background";
import { Composer } from "./composer";
import { useConversationChecks } from "./conversation-checks";
import { ComposerClosed, ComposerHeld } from "./composer-held";
import { EventInviteDialog } from "./event-invite-dialog";
import { ScheduledLine } from "./scheduled";
import { useAskAboutRow } from "../ask/ask-from";
import {
  useChannelAsk,
  useChannelAskStore,
  useDismissChannelTurn,
} from "../ask/ask-in-channel";
import {
  gifComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { taskPagePath } from "../tasks/task-paths";
import * as Sentry from "@sentry/nextjs";
import { BlockListLine } from "./block-list-line";
import { ImportantLine } from "./important-line";
import { SignedInCard } from "./signed-in-card";
import { JumpLine } from "./jump-line";
import { useMessageJump } from "./message-jump";
import { useMessageExtras } from "./message-extras";
import type { RowKit } from "./message-row";
import { useOpenMark, useReadCursor } from "./read-cursor";
import { useReceipt } from "@repo/hooks/conversation-receipt";
import { useOpenCard, useOpenPerson } from "../shell/box";
import { useRowPeople } from "./row-people";
import type { ThreadTools } from "./thread-pane";
import { useComposerMentions } from "@repo/hooks/composer-mentions";
import { Timeline } from "./timeline";
import { useRosterLookups } from "@repo/hooks/use-roster-lookups";
import { usePageOf } from "@repo/hooks/use-page-of";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { useMovedIn } from "@repo/hooks/use-moved-in";
import { useConversationRows } from "@repo/hooks/use-conversation-rows";
import { useConversationDraft } from "@repo/hooks/use-conversation-draft";
import { useComposerCard } from "@repo/hooks/use-composer-card";
import { useComposerTarget } from "@repo/hooks/use-composer-target";
import { reactionToggle } from "@repo/chat-core/reaction-spelling";
import { TaskBesideContext } from "../ask/task-beside";
import { ConversationHeader } from "./conversation-header";
import { ConversationSide } from "./conversation-side";
import { useSidePaneEdge } from "./side-pane-frame";
import { useConversationMenu } from "./use-conversation-menu";
import { useConversationPanes } from "./use-conversation-panes";
import { useComposerPlus } from "./use-composer-plus";
import { useInSight } from "../ui/use-in-sight";
import { TypingRow } from "./typing-row";
import { useOpen, useRouter } from "@repo/ui/web/page-move";

/**
 * One conversation (R6Chat, R6DMs): its header, its messages and the
 * composer. A channel reads "# Brothers" and how many are in it; a direct
 * conversation shows the person's face, and whether they're online.
 *
 * Beside it, one pane at a time (R6Chat, R6Thread, R15Messages): who is in
 * it, a thread the address names, a search inside it, its pinned messages,
 * or a channel's details behind the three dots. Where there is no room
 * beside it that pane takes the conversation's place, with a back arrow to it
 * (R15Shell).
 *
 * Two conversations can be on screen at once, one opened over another page or
 * over the other, so nothing in one may assume it is the only one: its draft,
 * its scroll, its jump and its thread are its own, and one out of sight reads
 * nothing and holds back no push (`useInSight`).
 *
 * The three dots are a real menu on every conversation (#7899), the same
 * rows as its right click in the sidebar (`useChannelRowMenus`): its
 * details, how it notifies you, its pinned messages, then the way out. A
 * conversation New message has just started sends the words written there as
 * it opens (`useConversationDraft`).
 *
 * A message the address names (`&message=`: a link, a notification, a
 * search hit from another conversation) is gone to as the conversation
 * opens, by today's rules (`useMessageJump`).
 *
 * Forward in a message's menu asks only where (`forward-picker.tsx`, #6524)
 * and opens the conversation picked at the side, where the message waits above
 * the composer until it is sent with whatever note is written under it, or
 * removed. Leaving the conversation forwards nothing.
 *
 * Everything under it is today's chat, opened to the new tree by name
 * (`spec/ui/cutover.md` § The fence): the one realtime manager and its
 * channel topic (`useChatChannel`), the outbox that sends what was written
 * offline, the block list, and the read cursor. This draws them; it changes
 * none of them.
 *
 * What the phone's conversation decides the same way is shared
 * (`@repo/hooks/use-conversation-rows` and the hooks imported beside it).
 * Web's own parts are the files beside this one: which pane is open
 * (`useConversationPanes`), the message menu (`useConversationMenu`), what
 * the composer makes (`useComposerPlus`), the header and the pane drawn.
 *
 * Between chapters it reads its names from the people in it, and what only a
 * chapter's own channel has is left out: `shared` below is that row.
 */
export function Conversation(props: ConversationProps) {
  return (
    <ConversationPeopleProvider channel={props.channel}>
      <OpenConversation {...props} />
    </ConversationPeopleProvider>
  );
}

type ConversationProps = {
  channel: ChatChannel;
  /**
   * Where a back arrow before the title goes, when Messages' list has given
   * the conversation its room (R15Shell).
   */
  back?: { to: string; onBack: () => void };
};

function OpenConversation({ channel, back }: ConversationProps) {
  const channelId = channel.id;
  const shared = isCouncilRow(channel) ? channel : null;
  const between = isBetweenChapters(channel);
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const { nameFor, isMember, markDeparted } = useRosterLookups();
  const { isOffline } = useNetwork();
  const chat = useChatChannel(channelId);
  const direct = isDirectChannel(channel);
  const title = direct
    ? conversationTitle(channel, viewerId, names.byId)
    : channel.name;
  // A channel's header counts who reads it; a group counts its own people, and
  // a conversation between chapters says its own.
  const members = useChannelMembers(channelId, {
    enabled: !direct && !between,
  });
  // Every row there says its sender's chapter, so the first rows wait for the
  // people: drawn without, each byline would move as they came.
  const peopleComing = useFirstHold(
    onFirstTry(useSharedPeople(between ? channelId : null)),
  );
  // Who `@` offers here and in a thread's reply (#6450 step 3d).
  const mentions = useComposerMentions(channelId);
  // Who moved in lately, as room tiles in the chapter's default channel
  // (Cutover 4.2, #6560): drawn from the house's `joined_at`, never stored.
  const movedIn = useMovedIn(channel.is_default === true);
  const { react, unreact, retry, discard, retryUnconfirmed, setPinned } = chat;
  const queryClient = useQueryClient();

  // Under your last message in a one-to-one conversation, whether it was
  // read: the same server word the Messages list shows.
  const receipt = useReceipt(channel, viewerId);

  // The connection mark in the sidebar says how this conversation's link is,
  // while it is on screen.
  const onScreen = useInSight();
  useReportOpenChatTransport(onScreen ? chat.connection : null);

  // What the member may do here.
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  // Managing the member's own chapter's channels says nothing between chapters.
  const canManage = between
    ? shared?.can_remove === true
    : can("channels:manage", permissions);
  const isAuditLog = channel.is_audit_log === true;
  const takesAnswers = channelTakesCardAnswers(channel);
  // Posting, replying and reacting, here and in a thread, and what stands
  // where the composer would.
  const {
    canPost,
    canReact,
    held,
    closedLine,
    textOnly,
    thread: inThread,
  } = channelWriting({
    channel,
    hold: useComposerHold(channel),
    isCouncil: useIsCouncil(),
  });
  const threads = allowsThreads(channel);

  const router = useRouter();
  const open = useOpen();
  // The pane beside: a thread, who is in it, a search, a form, its details.
  const readerIds = useConversationReaders(channel);
  const panes = useConversationPanes({ channel, readerIds, direct, threads });
  const {
    side,
    named,
    openThread,
    openForm,
    openFormInThread,
    scheduleFindTime,
    scheduleInThread,
  } = panes;
  const openPopout = useOpenPerson();
  const openCardOn = useOpenCard();

  const { thread, blockState, blockList } = useThreadBlockList(
    chat.messages,
    viewerId,
  );
  const drawn = useConversationRows(chat, thread);
  const { rows, newestKey, onlyDeletedLoaded } = drawn;
  const checks = useConversationChecks({
    channelId,
    viewerId,
    rows,
    messages: chat.messages,
    names: names.byId,
  });
  // Someone who joined after the roster loaded is named above their message.
  useRosterCatchUp([], chat.messages);
  // Who wrote each row and what its people open (#7602), and a reply's
  // quote of what it answers (#8205), each row reading its own parent.
  const people = useRowPeople({
    channelId,
    messages: chat.messages,
    blockState,
    viewerId,
  });
  const quotes = useReplyQuotes<string>({
    messages: chat.messages,
    blockState,
    viewerId,
    authorOf: people.authorOf,
  });

  // "Post for everyone here": checked from the turn, then waiting in the
  // box until Send posts it, with what was written going after it.
  const askPostStage = useAskPostStage({
    channelId,
    store: useChannelAskStore(),
    dismiss: useDismissChannelTurn(),
  });
  useFailureToast(askPostStage.flow.failure, {
    track: "Post an Ask answer: failed",
    retry: askPostStage.flow.start,
  });
  // Everything sent from here takes the list to the newest first (`Timeline`'s
  // `follow`).
  const [follow, setFollow] = useState(0);
  const followSend = useCallback(() => setFollow((count) => count + 1), []);
  const { send: sendMessage } = chat;
  const send = useCallback<typeof sendMessage>(
    (...message) => {
      followSend();
      return sendMessage(...message);
    },
    [followSend, sendMessage],
  );
  // The one thing waiting in the box: a reply, an edit, a forward or an
  // answer to post.
  const waits = useComposerTarget({
    messages: chat.messages,
    send,
    clearDraft: () => {
      chat.setDraft("");
      chat.setDraftPicks(NO_DRAFT_PICKS);
    },
    stage: askPostStage,
    nameFor,
    authorOf: people.authorOf,
    errorToast,
  });
  const { target, startReply, takeReply, giveBack } = waits;
  // The card waiting in the box (#8187), shown when no reply, edit or
  // forward holds it.
  const waiting = useComposerCard({
    channelId,
    viewerId,
    canPost,
    inFront: true,
    isOffline,
    covered: target !== null,
    nameOf: people.nameOf,
    sendCard: (card, note) => {
      followSend();
      return card.kind === "gif"
        ? checks.send((clientMessageId) =>
            chat.sendCard(card, note, clientMessageId),
          )
        : chat.sendCard(card, note);
    },
    toasts: { toast, errorToast },
    warningTrack: "conversation: answer warning",
    report: (cause, tags) => Sentry.captureException(cause, { tags }),
  });
  const { card: waitingCard, setCard: setWaitingCard } = waiting;
  // The waiting card's own form is open again (Edit poll): only its form
  // can open while a card waits, since the plus greys the rest.
  const cardFormOpen =
    waitingCard !== null && waitingCard.made && side?.kind === waitingCard.kind;
  const composerTarget: ComposerTarget | null =
    target ?? (waitingCard ? { kind: "card", card: waitingCard } : null);

  // `@Frapp` from this conversation's composer (#4713, #7370): the question
  // is asked, not sent, and its answer is drawn here for this member alone,
  // under the message that is newest now. Null for a member without Ask.
  const channelAsk = useChannelAsk(channelId);
  const composerAsk = useMemo(
    () =>
      channelAsk && !between
        ? {
            busy: channelAsk.busy,
            send: (question: string) =>
              channelAsk.send({
                // The server names no direct conversation, so nor does its
                // question's chip.
                channelName: direct ? null : channel.name,
                question,
                after: newestKey,
              }),
          }
        : null,
    [channelAsk, between, direct, channel.name, newestKey],
  );
  // Files dropped anywhere on the conversation join the message (3b).
  const pane = useRef<HTMLElement | null>(null);
  // A file dropped where nothing takes it (the thread beside, a read-only
  // channel, a message being edited) is refused rather than opened by the
  // browser in place of the app, as today's chat refuses one.
  useEffect(() => {
    const refuse = (event: DragEvent) => {
      if (Array.from(event.dataTransfer?.types ?? []).includes("Files")) {
        event.preventDefault();
      }
    };
    window.addEventListener("dragover", refuse);
    window.addEventListener("drop", refuse);
    return () => {
      window.removeEventListener("dragover", refuse);
      window.removeEventListener("drop", refuse);
    };
  }, []);
  const modules = useChapterModules();

  // The channel's next meeting (#7689): its card in the header, its pane
  // beside the chat, and a message onto its agenda. A channel's own
  // conversation only, where Calendar is on.
  const meeting = useChannelMeeting(channelId, {
    enabled: !direct && !isAuditLog && !between && modules.isEnabled("events"),
  });
  const { add: addMessageToAgenda, addingFrom } = useMessageToAgenda({
    channelId,
    meeting,
    toast,
  });
  // A forward's copy goes on the agenda only where the viewer's block list
  // clears its author, as Copy text copies it (#6997).
  const addToAgenda = useCallback(
    (message: ChatMessage) =>
      addMessageToAgenda(
        message,
        copyableText(withForwardedMasked(message, blockState, viewerId)),
      ),
    [addMessageToAgenda, blockState, viewerId],
  );
  const { openMeeting } = panes;
  const agenda = useMemo(
    () =>
      meeting
        ? {
            meeting,
            onAdd: addToAgenda,
            onOpen: openMeeting,
          }
        : null,
    [meeting, addToAgenda, openMeeting],
  );
  // A meeting that is over draws no pane.
  const meetingOver = side?.kind === "meeting" && meeting === null;
  // Over the conversation the pane beside takes its place, and the
  // conversation waits hidden under it, so going back finds the timeline
  // where it was.
  const covered = panes.covers && !meetingOver;
  const inSight = onScreen && !covered;
  const { markRead, markUnread, stamped } = useReadCursor(channelId, inSight);
  const mark = useOpenMark(channelId, stamped);
  // Going to one message: the one the address names as the conversation
  // opens, a pin, a search hit, a reply's quote.
  const jumping = useMessageJump({
    named,
    ...drawn.jump,
  });
  const { jumpTo } = jumping;
  // From a pane, which may be over the conversation.
  const goTo = panes.covers ? panes.goToUnder : jumpTo;

  // The header's ⋯ (#7899): the same rows, order and questions as the
  // conversation's own right click in the sidebar and on Messages
  // (`useChannelRowMenus`), less what the header shows as symbols of its
  // own (a channel's Pinned).
  const unreadCounts = sidebarUnreadCounts(useAllUnread());
  const categories = useCategories().data;
  const headerMenu = useChannelRowMenus({
    onOpen: () => undefined,
    categories: (categories ?? []) as ChapterCategoryRow[],
    isUnread: (id) => (unreadCounts?.get(id)?.unreadCount ?? 0) > 0,
    // A row opens its pane; it never closes one.
    onDetails: () =>
      side?.kind === "details" ? undefined : panes.toggle("details"),
    onPinnedMessages: () =>
      side?.kind === "pinned" ? undefined : panes.toggle("pinned"),
    // A group's people, as its header has no Members symbol.
    onPeople: panes.showMembers,
    conversations: { titleOf: () => title },
    // New channel in its category belongs to the list, not one channel.
    omit: direct
      ? ["new-channel"]
      : ["pinned-messages", "new-channel", "people"],
  });
  // Ask first (#8548), with this channel attached. A direct conversation has
  // none, nor has one between chapters: the server reads no record for one.
  const askAbout = useAskAboutRow(
    "channel",
    direct || between ? null : channelId,
  );
  const channelRows = headerMenu.entriesFor(channel);
  const headerEntries: MenuEntry[] = askAbout
    ? [askAbout, "separator", ...channelRows]
    : channelRows;

  // New message's first words, words sent here from an answer, and Mention.
  const mentionSender = useConversationDraft({
    channelId,
    viewerId,
    canPost,
    canSend: viewerId !== null,
    wordsReady: chat.draftReady,
    chat: { ...chat, send },
    setDraftPicks: chat.setDraftPicks,
    tellFirstMessage: tellAs("conversation: line"),
    toast,
  });
  // Today's other rows on a message: Flag, the GIF star, Remove preview,
  // and Time out, Mute and Block on someone else's (#7590). An edit open in
  // the composer holds its field, so Mention waits until it closes.
  const extras = useMessageExtras({
    channel,
    viewerId,
    blockState,
    permissions,
    canManage,
    between,
    nameFor,
    onNotAMember: markDeparted,
    flag: chat.flag,
    removePreview: chat.removePreview,
    mention: canPost && target?.kind !== "edit" ? mentionSender : undefined,
  });
  const { extrasFor } = extras;

  // Forward (#6524): the picker asks only where, and the message then waits
  // above that conversation's composer (`staged-forward`): this one's too,
  // where a pane over it gives it back.
  useWaitingForward({
    channelId,
    canWait: canPost && !between,
    inFront: true,
    nameFor,
    setTarget: waits.replace,
    errorToast,
  });
  const forwardTo = (
    waiting: ForwardTarget,
    destination: ForwardDestination,
  ) => {
    stageForward(destination.id, waiting);
    if (destination.id === channelId) panes.uncover();
    else {
      open(
        chatAddress(destination.id, destination.direct ? "direct" : "channels"),
        "side",
      );
    }
  };
  // A forward's Send: one key as written, the row into the timeline at
  // once (`useChannelPass`).
  const pass = useChannelPass(channelId);

  // What a sent item's Open goes to: its own page, which already exists.
  const openSentItem = (card: ComposerCard) => {
    if (!card.recordId) return;
    if (card.kind === "task") router.push(taskPagePath(card.recordId));
    else if (card.kind === "event") router.push(eventWebHref(card.recordId));
    else if (card.kind === "document") {
      router.push(documentWebHref(card.recordId));
    } else if (card.kind === "minutes") {
      router.push(minutesWebHref(card.recordId));
    }
  };
  const menu = useConversationMenu({
    channelId,
    viewerId,
    blockState,
    isMember,
    canPost,
    canReply: canPost,
    canManage,
    isAuditLog,
    between,
    takesAnswers,
    threads,
    chat,
    extrasFor,
    meeting,
    addToAgenda,
    markUnread,
    openThread,
    startReply,
    startEdit: waits.replace,
    forwardTo,
  });
  const { menuOf, remind, remindPick, report, startForward } = menu;

  const sendLater = useComposerSendLater(channelId, isOffline);
  const { create, slash, seeded } = useComposerPlus({
    channelId,
    viewerId,
    between,
    dispatchSlash: chat.dispatchSlash,
    openForm: panes.openPane,
  });

  // The album offer under a burst of the member's own photos (#6462): a
  // channel's own conversation only, never a thread, a pin or a search hit.
  // Shared with the phone's channel (`useAlbumOffer`).
  const album = useAlbumOffer({
    channelId,
    messages: chat.messages,
    viewerId,
    enabled: !direct && !isAuditLog && !between,
    canKeep: canManage,
    toast,
    // Photos' own address, which the new Photos serves (#7694).
    openAlbum: (albumId) => router.push(albumAddress(albumId)),
  });
  const albumOffer = album.offer;

  const memberCount = members.data ? (members.data as unknown[]).length : null;
  const { act: answer } = chat;

  // Who this conversation's `@` words could have addressed, for its chips.
  const mentionTargets = useMentionTargets();
  // A name, face or chip in the conversation (or a thread beside it) opens
  // the member's card to its right; the pane beside stays as it was.
  const pageOf = usePageOf();
  const openCard = useCallback(
    (
      userId: string,
      anchor: HTMLElement,
      side: "left" | "right" | "bottom",
    ) => {
      const page = pageOf(userId);
      if (!page) return;
      const chapterId = page.kind === "outside" ? page.chapterId : undefined;
      openPopout({ userId, chapterId, anchor, side });
    },
    [openPopout, pageOf],
  );
  const openProfile = useCallback(
    (userId: string, anchor: HTMLElement) => openCard(userId, anchor, "right"),
    [openCard],
  );
  // With one other person, the header names them, and their name opens their
  // card. At another chapter the row has who they are, so their card doesn't
  // wait for the conversation's people.
  const outside =
    isOutsideRow(channel) && channel.closed === null ? channel : null;
  const outsideId = outside?.person.user_id;
  const outsideChapterId = outside?.chapter.id;
  const other = channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
  const openPerson =
    outsideId && outsideChapterId
      ? (anchor: HTMLElement) =>
          openPopout({
            userId: outsideId,
            chapterId: outsideChapterId,
            anchor,
            side: "bottom",
          })
      : other && pageOf(other)
        ? (anchor: HTMLElement) => openCard(other, anchor, "bottom")
        : undefined;
  // A row of the member list opens it to the list's left, over the
  // conversation (Paul, 2026-12-17).
  const openMember = useCallback(
    (userId: string, anchor: HTMLElement) => openCard(userId, anchor, "left"),
    [openCard],
  );
  // This browser's density here: its pick, the channel's own, or Cozy in
  // an Always-formal channel (`useChatDensity`, § Chat density). The open
  // channel's row says whether it is Always formal, copied into the store
  // every density read goes through, as today's chat copies its list.
  const displayLocked = channel.display_locked === true;
  useEffect(() => {
    setChannelLocked(channelId, displayLocked);
  }, [channelId, displayLocked]);
  const density = useChatDensity(channelId);
  // What sits behind the messages, already while they load (#8028). A
  // task's pill and code paint an opaque fill over it
  // (`OnBackground` says why).
  const background = useConversationBackground(channel);
  // Today's "1 important message" (#4186), over the top of the messages.
  const important = useImportantMessages(
    between ? null : channelId,
    chat.isLoading ? undefined : chat.messages,
    { isOnScreen: () => inSight },
  );
  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      density,
      ...people,
      quotes,
      openProfile,
      reactionsOf: (message) =>
        visibleReactions(message.reactions, blockState, viewerId),
      reactionsComing: (message) =>
        reactionChipsComing(message.reactions, blockState, viewerId),
      menuOf,
      canReply: canPost,
      startReply,
      canReact,
      toggleReaction: reactionToggle(viewerId, react, unreact),
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => {
        checks.letGo(message.client_message_id);
        void discard(message.client_message_id);
      },
      replay: async (message) => {
        if (!message._replay) return;
        const result = await retryUnconfirmed(message._replay);
        const outcome = slashRunOutcome(result, { name: "points" });
        const track = "conversation: points retry";
        if (outcome.failure !== null)
          errorToast({ line: outcome.failure, track });
        else if (result.resolved) toast({ line: result.resolved, track });
        else if (result.onRow)
          toast({ line: SLASH_WORDS.stillUnconfirmed, track });
        else if (outcome.lasting)
          toast({ line: outcome.lasting, track, lasting: true });
      },
      openThread: threads ? openThread : null,
      jumpTo,
      // Nothing in the audit log or an archived conversation is answered
      // (the server refuses it too, #5388).
      act:
        isAuditLog || !takesAnswers
          ? null
          : (message, actionType, payload) =>
              void answer(message.id, actionType, payload),
      readerIds,
      agenda,
      openForm,
      scheduleFindTime,
    }),
    [
      agenda,
      openForm,
      scheduleFindTime,
      viewerId,
      density,
      blockState,
      menuOf,
      canPost,
      startReply,
      canReact,
      react,
      unreact,
      retry,
      discard,
      retryUnconfirmed,
      threads,
      openThread,
      jumpTo,
      isAuditLog,
      takesAnswers,
      answer,
      readerIds,
      people,
      quotes,
      openProfile,
      checks,
    ],
  );

  // What a thread beside the conversation shares with it: the people, the
  // member's rules here, and the channel's own row writes.
  const {
    edit: editRow,
    delete: deleteRow,
    closePoll,
    closeCard: closeCardRow,
  } = chat;
  const threadTools = useMemo<ThreadTools>(
    () => ({
      viewerId,
      authorOf: kit.authorOf,
      nameOf: kit.nameOf,
      openProfile,
      mentionedIn: kit.mentionedIn,
      forwardOf: kit.forwardOf,
      flagOf: kit.flagOf,
      flair: kit.flair,
      density: kit.density,
      isMember,
      canManage,
      canReply: inThread.canPost,
      canReact: inThread.canReact,
      canPost,
      held: inThread.held,
      closedLine: inThread.closedLine,
      isAuditLog,
      between,
      react,
      unreact,
      edit: (id, text, root, picks, roles) =>
        editRow(id, text, root, picks, roles),
      remove: (id, root) => deleteRow(id, root),
      setPinned: (id, pinned) => setPinned(id, pinned),
      remind,
      remindPick,
      report,
      act: kit.act ? answer : null,
      readerIds,
      closePoll: (id, root) => closePoll(id, root),
      closeCard: (id, root, kind) => closeCardRow(id, root, kind),
      scheduleFindTime: scheduleInThread,
      openForm: openFormInThread,
      forward: startForward,
      mentions,
      extrasFor,
    }),
    [
      extrasFor,
      startForward,
      viewerId,
      kit.authorOf,
      kit.nameOf,
      openProfile,
      kit.mentionedIn,
      kit.forwardOf,
      kit.flagOf,
      kit.flair,
      kit.density,
      isMember,
      canManage,
      inThread.canPost,
      inThread.canReact,
      canPost,
      inThread.held,
      inThread.closedLine,
      isAuditLog,
      between,
      react,
      unreact,
      editRow,
      deleteRow,
      setPinned,
      remind,
      remindPick,
      report,
      kit.act,
      answer,
      readerIds,
      closePoll,
      closeCardRow,
      scheduleInThread,
      openFormInThread,
      mentions,
    ],
  );

  const heading = direct ? title : `# ${title}`;
  // What it opened beside itself last is what Escape leaves.
  const frame = usePaneFrame();
  const edgeClass = useSidePaneEdge();
  const escapesSide = panes.top && !meetingOver;
  const ownFrame = useMemo(
    () => (frame && escapesSide ? { ...frame, top: false } : frame),
    [frame, escapesSide],
  );
  // Who is typing, under the last message (or the empty line), less anyone
  // the viewer blocked. A one-to-one conversation's header already names
  // the typist, so its row shows the face and dots alone. Between chapters
  // nobody is told that someone has the conversation open.
  const typing = between ? null : (
    <TypingRow
      typingUsers={chat.typingUsers}
      blockState={blockState}
      viewerId={viewerId}
      named={channel.type !== "DM"}
      onTypists={checks.setTypists}
    />
  );

  return (
    // Around the timeline and the thread or pinned list beside it, so every
    // row reads its `@` words against the same names (#7602).
    <MentionChipTargetsContext.Provider value={mentionTargets}>
      <PaneFrameContext value={ownFrame}>
        <Pane ref={pane} aria-label={title} hidden={covered}>
          <ConversationHeader
            channel={channel}
            title={title}
            heading={heading}
            direct={direct}
            viewerId={viewerId}
            back={back}
            memberCount={memberCount}
            meeting={meeting}
            entries={headerEntries}
            panes={panes}
            onOpenPerson={openPerson}
          />
          <BlockListLine
            status={blockList.status}
            heldCount={thread.heldCount}
            onRetry={blockList.retry}
            isRetrying={blockList.isRetrying}
            isPaused={blockList.isPaused}
          />
          <JumpLine notice={jumping.notice} onDismiss={jumping.dismiss} />
          <ImportantLine
            strip={important}
            hidden={jumping.notice !== null}
            nameFor={nameFor}
            onJump={(messageId) => {
              important.markSeen([messageId]);
              goTo(messageId);
            }}
          />
          {/* The channel's background behind its messages (#3973); the
            stage above it is positioned, so it paints over the background. */}
          <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
            <ChatBackground background={background} />
            <OnBackground.Provider value={background !== null}>
              <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
                {chat.loadError && chat.messages.length === 0 ? (
                  <div
                    className={cn(
                      "fr:flex fr:flex-1 fr:items-center fr:justify-center",
                      edgeClass,
                    )}
                  >
                    <ErrorCard
                      title={CHANNEL_VIEW_WORDS.failed}
                      error={chat.loadError}
                      onRetry={() =>
                        void queryClient.refetchQueries({
                          queryKey: chatMessagesKey(channelId),
                        })
                      }
                    />
                  </div>
                ) : peopleComing ||
                  (chat.isLoading && chat.messages.length === 0) ||
                  (onlyDeletedLoaded && chat.hasOlder && !chat.olderError) ? (
                  <ConversationSkeleton
                    density={density}
                    side={frame?.spot === "side"}
                  />
                ) : rows.length === 0 && thread.heldCount === 0 ? (
                  <div
                    className={cn(
                      "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-3 fr:overflow-y-auto fr:pb-4",
                      edgeClass,
                    )}
                  >
                    <EmptyPlace place={canPost ? "channel" : "quietChannel"} />
                    {/* Someone writing the first message still shows. */}
                    {typing}
                  </div>
                ) : (
                  <TaskBesideContext value={panes.openSuggestedTask}>
                    <Timeline
                      channelId={channelId}
                      name={title}
                      rows={rows}
                      heldCount={
                        blockListNotice(blockList.status, thread.heldCount)
                          ? 0
                          : thread.heldCount
                      }
                      kit={kit}
                      receipt={receipt}
                      albumOffer={albumOffer}
                      addingAgendaId={addingFrom}
                      mark={mark}
                      onMarkRead={markRead}
                      inFront={inSight}
                      hasOlder={chat.hasOlder}
                      olderFillsIn={olderFillsIn(
                        chat.hasOlder,
                        chat.messages.length,
                      )}
                      // A window whose read messages were all deleted since still holds
                      // the cursor: the "New" line never pages history for it (today's
                      // guard). Scrolling up still pages on.
                      olderMayHoldCursor={
                        chat.hasOlder &&
                        !loadedReachesCursor(chat.messages, mark)
                      }
                      isLoadingOlder={chat.isLoadingOlder}
                      olderError={Boolean(chat.olderError)}
                      loadOlder={() => void chat.loadOlder()}
                      follow={follow}
                      landing={jumping.landing}
                      jumping={jumping.active}
                      endJump={jumping.dismiss}
                      movedIn={movedIn}
                      askPost={channelAsk && !between ? askPostStage : null}
                      onVisibleMessages={important.reportVisible}
                      dayHidden={
                        jumping.notice !== null ||
                        (important.total > 0 && important.next !== null)
                      }
                      footer={typing}
                      checks={checks}
                    />
                  </TaskBesideContext>
                )}
              </div>
            </OnBackground.Provider>
          </div>
          {direct || between ? null : <SignedInCard />}
          {isAuditLog || between ? null : (
            <ScheduledLine channelId={channelId} />
          )}
          {canPost ? (
            <Composer
              placeholder={
                direct
                  ? COMPOSER_WORDS.personPlaceholder(title)
                  : COMPOSER_WORDS.channelPlaceholder(title)
              }
              draft={chat.draft}
              onDraftChange={chat.setDraft}
              target={composerTarget}
              onCancelTarget={waits.cancel}
              card={{
                editing: cardFormOpen,
                warn: waiting.warn,
                onEdit: () => {
                  if (!waitingCard) return;
                  const kind = waitingCard.kind;
                  if (!waitingCard.made) {
                    openSentItem(waitingCard);
                    return;
                  }
                  if (kind === "poll" || kind === "event" || kind === "task") {
                    panes.openPane(kind);
                  }
                },
                onRemove: () => {
                  if (cardFormOpen) panes.close();
                  setWaitingCard(null);
                },
                onSend: waiting.send,
                // A GIF from the plus waits as a card, to go with words.
                onStageGif: textOnly
                  ? undefined
                  : (gif) => setWaitingCard(gifComposerCard(gif)),
              }}
              ask={composerAsk}
              askPost={waits.askPost}
              onTyping={chat.emitTyping}
              sendsAhead
              offline={isOffline}
              onSend={(text, _ready, mentionPicks, rolePicks) => {
                // Refused before it becomes a row (signed out): the send says
                // so, and everything stays in the box, the reply included.
                const reply = viewerId ? takeReply() : null;
                const box = textOnly ? null : boxOf(channelId);
                let sentAs = "";
                const sent = checks
                  .send((clientMessageId) => {
                    sentAs = clientMessageId;
                    return send(text, {
                      replyToId: reply?.messageId,
                      box,
                      mentionPicks,
                      rolePicks,
                      clientMessageId,
                    });
                  })
                  .then(
                    () => ({ queued: true }) as const,
                    (error: unknown) => {
                      errorToast({
                        line: failureLine(error, COMPOSER_WORDS.sendFailed),
                        track: "conversation: send refused",
                      });
                      return {
                        queued: false,
                        giveBack: () => {
                          if (reply) giveBack(reply);
                          if (box) sendingFiles.giveBack(sentAs, box);
                        },
                        letGo: () => sendingFiles.letGo(sentAs),
                      } as const;
                    },
                  );
                return viewerId ? sent : false;
              }}
              // Before they write back only text goes: the plus has nothing to
              // add, and a file pasted or dropped isn't taken.
              uploadTo={textOnly ? null : channelId}
              dropZone={textOnly ? undefined : pane}
              // A GIF goes as its own message, a reply when one is staged.
              onSendGif={
                textOnly
                  ? undefined
                  : (gif) => {
                      const reply = viewerId ? takeReply() : null;
                      followSend();
                      void checks
                        .send((clientMessageId) =>
                          chat.sendGif(gif, {
                            replyToId: reply?.messageId ?? null,
                            clientMessageId,
                          }),
                        )
                        .catch((error: unknown) => {
                          errorToast({
                            line: failureLine(error, COMPOSER_WORDS.gifFailed),
                            track: "conversation: GIF refused",
                          });
                          if (reply) giveBack(reply);
                        });
                    }
              }
              onSaveEdit={(messageId, text, mentionPicks, rolePicks) =>
                chat.edit(messageId, text, null, mentionPicks, rolePicks)
              }
              // A failure rejects: the composer keeps what waits and the
              // note, and says why under the field. The message leaving the box is all a
              // screen reader would otherwise get.
              onForward={async (messageId, note, mentionPicks) => {
                await pass.forward(messageId, note, mentionPicks);
                followSend();
                toast({ line: FORWARD_DONE_ANNOUNCEMENT });
              }}
              // A forward, or a task, event or shared card, has no outbox to
              // wait in.
              hold={
                isOffline && target?.kind === "forward"
                  ? COMPOSER_WORDS.forwardOffline
                  : waiting.hold
              }
              create={textOnly ? undefined : create}
              mentions={mentions}
              draftPicks={chat.draftPicks}
              onDraftPicksChange={chat.setDraftPicks}
              sendLater={between ? null : sendLater}
              slash={between ? null : slash}
            />
          ) : held ? (
            <ComposerHeld hold={held} />
          ) : closedLine ? (
            <ComposerClosed line={closedLine} />
          ) : null}
        </Pane>
      </PaneFrameContext>
      {panes.drawn.map((drawn) => (
        <ConversationSide
          key={`${drawn.pane.kind}:${drawn.pane.kind === "thread" ? drawn.pane.rootId : ""}`}
          drawn={drawn}
          panes={panes}
          channel={channel}
          title={title}
          heading={heading}
          direct={direct}
          viewerId={viewerId}
          permissions={permissions}
          canManage={canManage}
          isAuditLog={isAuditLog}
          chat={chat}
          tools={threadTools}
          meeting={meeting}
          seeded={seeded}
          editingCard={cardFormOpen ? waitingCard : null}
          stageCard={setWaitingCard}
          onPosting={followSend}
          onGo={goTo}
          onOpenMember={openMember}
          openMemberId={openCardOn?.side === "left" ? openCardOn.userId : null}
        />
      ))}
      {menu.node}
      {waiting.invite ? <EventInviteDialog {...waiting.invite} /> : null}
      {extras.node}
      {headerMenu.dialogs}
      <MakeAlbumDialog
        channelId={channelId}
        channelName={channel.name}
        burst={album.making}
        onClose={album.closeDialog}
        onMade={album.onMade}
      />
    </MentionChipTargetsContext.Provider>
  );
}
