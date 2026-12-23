"use client";

import { failureLine } from "@repo/hooks/error-copy";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ViewerImage } from "@repo/chat-core/attachments";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import {
  reactionChipsComing,
  visibleReactions,
  withForwardedMasked,
} from "@repo/chat-core/blocks";
import {
  replyTarget,
  type ComposerTarget,
  editTargetFor,
} from "@repo/chat-core/composer-target";
import { setChannelLocked } from "@repo/chat-core/density";
import {
  forwardTargetLine,
  forwardTargetNamesAuthor,
  forwardTargetOf,
  type ForwardTarget,
} from "@repo/chat-core/forward";
import { decorateThread } from "@repo/chat-core/grouping";
import {
  channelAllowsReplies,
  channelAllowsThreadReplies,
  channelAllowsThreads,
  copyableText,
  rosterMembership,
} from "@repo/chat-core/message-actions";
import {
  closableCardKind,
  messageMenuInputFor,
} from "@repo/chat-core/message-menu";
import {
  FIND_TIME_LINK_FAILED_TITLE,
  findTimeNotLinkedLine,
} from "@repo/chat-core/find-times";
import {
  findTimeSchedule,
  type FindTimeSchedule,
  type FindTimeScheduleLink,
} from "@repo/chat-core/find-time-schedule";
import {
  stageForward,
  takeStagedForward,
} from "@repo/chat-core/staged-forward";
import { takeStagedCard } from "@repo/chat-core/staged-card";
import {
  chatMessagesKey,
  reactionActionType,
  type ChatMessage,
} from "@repo/chat-core/types";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { useQueryClient } from "@tanstack/react-query";
import {
  movedInArrivals,
  useAskPostInComposer,
  useAskPostStage,
  otherMemberId,
  resolveAuthorLabel,
  useHouse,
  useChannelMembers,
  useChannels,
  useChapterRoster,
  useMemberDisplayNames,
  useMyPermissions,
  useRemindMe,
  useRosterCatchUp,
  useViewerUserId,
  useImportantMessages,
  canSetChannelBackground,
  canSetChannelDisplayLock,
  conversationTitle,
  useComposerSendLater,
  useCategories,
  useChannelUnreadCounts,
  sidebarUnreadCounts,
  useComposerHold,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  canAddMessageToAgenda,
  useChannelMeeting,
  useMessageToAgenda,
} from "@repo/hooks/channel-meeting";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  FORWARD_UNAVAILABLE_BODY,
  type ForwardDestination,
} from "@repo/hooks/forward-destinations";
import { useChannelPass } from "@repo/hooks/channel-pass";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import { useAlbumOffer } from "@repo/hooks/use-photo-burst-offer";
import { useStagedWords } from "@repo/hooks/use-staged-words";
import {
  CONTROL_WORDS,
  backLabel,
  can,
  channelTakesCardAnswers,
  isDirectChannel,
  CHANNEL_VIEW_WORDS,
  CHAT_DETAILS_PANE,
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  CONVERSATION_MENU_WORDS,
  documentWebHref,
  draftWithMention,
  eventWebHref,
  minutesWebHref,
  MESSAGE_MENU_WORDS,
  mentionPickLabel,
  NO_DRAFT_PICKS,
  ONE_SHOT_ADDRESS_PARAMS,
  SIDE_PANE_WORDS,
  withMentionPick,
  moreLabel,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import {
  PLUS_MENU_CREATE_ROWS,
  plusCreateForms,
} from "@repo/chat-core/plus-menu";
import { awayWordOf } from "@repo/hooks/presence-status";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { useNetwork } from "@/lib/providers/network-provider";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatDensity } from "@/lib/chat/chat-density";
import {
  closeAddress,
  consumeAddressParam,
  pushAddress,
} from "@/lib/address/address";
import {
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
  chatDeepLink,
} from "@/lib/chat/chat-links";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { blockListNotice } from "@repo/chat-core/block-copy";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import {
  chatAddress,
  CONVERSATION_PATHS,
  useGoToConversation,
  useOpenChannelDesk,
} from "../shell/open-channel";
import { useChannelRowMenus } from "../shell/channel-menu";
import { useShellPanel } from "../shell/shell-panel";
import { PanelBesideContext, useWindowForm } from "../shell/use-window-form";
import { Face } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { copyText as copyWords } from "../ui/copy";
import { EmptyLine, ErrorCard } from "../ui/states";
import { ConversationSkeleton } from "./conversation-skeleton";
import { errorToast, tellAs, tellNoticeAs, toast } from "../ui/toast";
import { toastLine } from "../root/toast-bridge";
import { MakeAlbumDialog } from "./album-offer";
import { useChapterModules } from "./chapter-modules";
import { MeetingHeaderCard, MeetingPane } from "./meeting-pane";
import { useConversationBackground } from "@repo/hooks/conversation-background";
import { ChatBackground } from "./chat-background";
import {
  CloseCardDialog,
  ClosePollDialog,
  closablePoll,
  type ClosingCard,
} from "./close-poll-dialog";
import {
  Composer,
  ComposerClosed,
  ComposerHeld,
  type ComposerCreate,
  type ComposerSlash,
} from "./composer";
import { EventInviteDialog } from "./event-invite-dialog";
import { ScheduledLine } from "./scheduled";
import { useAskAboutRow } from "../ask/ask-from";
import {
  useChannelAsk,
  useChannelAskStore,
  useDismissChannelTurn,
} from "../ask/ask-in-channel";
import {
  keepCreateDraft,
  useKeptCreateKinds,
  useWaitingCard,
} from "@repo/hooks/create-drafts";
import {
  composerCardOfflineHold,
  composerCardSendError,
  gifComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import { useDocumentChannelReach } from "@repo/hooks/use-documents";
import {
  eventReachNotice,
  sharedEventIdOf,
  useEventChannelReach,
  waitingCardWarn,
} from "@repo/hooks/use-event-reach";
import { taskPagePath } from "../tasks/task-paths";
import type { DispatchResult } from "@repo/chat-core/dispatch";
import { rosterResolver } from "@repo/chat-core/match-member";
import { slashRunOutcome } from "@repo/chat-core/slash-step";
import * as Sentry from "@sentry/nextjs";
import { CreatePane } from "./create-pane";
import { DeleteMessageDialog } from "./delete-dialog";
import { DetailsPane } from "./details-pane";
import {
  sendFirstMessage,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import { S } from "../ui/symbol";
import { ForwardPicker } from "./forward-picker";
import { BlockListLine } from "./block-list-line";
import { ImportantLine } from "./important-line";
import { SignedInCard } from "../onboarding/welcome-back/signed-in-card";
import { MembersPane } from "./members-pane";
import { LinksPane } from "./links-pane";
import { OverBackgroundContext } from "./over-background";
import { JumpLine } from "./jump-line";
import { useMessageJump } from "./message-jump";
import { useMessageExtras } from "./message-extras";
import { messageMenu } from "./message-menu";
import type { RowKit } from "./message-row";
import { PinnedPane } from "./pinned-pane";
import { RemindDialog } from "./remind-dialog";
import { ReportDialog } from "./report-dialog";
import { useOpenMark, useReadCursor, useReceipt } from "./read-cursor";
import { SearchPane, type SearchHit } from "./search-pane";
import { MemberPopout, useMemberPopout } from "./member-popout";
import { useMentionTargets, useRowPeople } from "./row-people";
import {
  sidePaneFor,
  useMembersShown,
  type AskedPane,
  type OpenForm,
} from "./side-pane";
import { FormPagePane } from "./form-pages";
import { NewEventPane } from "../events/event-form";
import { ThreadPane, type ThreadTools } from "./thread-pane";
import { useComposerMentions } from "./composer-mentions";
import { Timeline } from "./timeline";
import { TypingRow } from "./typing-row";

/** When a reminder will come, or why it couldn't be set. */
const sayReminder = tellNoticeAs("conversation: reminder");

/**
 * What closing a thread takes off the address: `thread=`, and the
 * `message=` beside it, which names a reply in that thread (#7194). Left
 * behind, that reply would become a jump in the timeline, which never holds
 * it, and end on "can't reach".
 */
const THREAD_PARAMS = [CHAT_THREAD_PARAM, CHAT_MESSAGE_PARAM] as const;

/** The one-shot mark that opens a pane as the conversation opens (#6450). */
const PANE_MARK = ONE_SHOT_ADDRESS_PARAMS.pane;

/**
 * One conversation (R6Chat, R6DMs): its header, its messages and the
 * composer. A channel reads "# Brothers" and how many are in it; a direct
 * conversation shows the person's face, and whether they're online.
 *
 * Beside it, one pane at a time (R6Chat, R6Thread, R15Messages): who is in
 * it, a thread the address names, a search inside it, its pinned messages,
 * or a channel's details behind the three dots. In a narrow window that
 * pane takes the conversation's place, with a back arrow to it (R15Shell).
 *
 * The three dots are a real menu on every conversation (#7899), the same
 * rows as its right click in the sidebar (`useChannelRowMenus`): its
 * details, how it notifies you, its pinned messages, then the way out. A conversation New message has
 * just started sends the words written there as it opens
 * (`takeFirstMessage`).
 *
 * A message the address names (`&message=`: a link, a notification, a
 * search hit from another conversation) is gone to as the conversation
 * opens, by today's rules (`useMessageJump`).
 *
 * Forward in a message's menu asks only where (`forward-picker.tsx`, #6524)
 * and opens the conversation picked, where the message waits above the
 * composer until it is sent with whatever note is written under it, or
 * removed. Leaving the conversation forwards nothing.
 *
 * Everything under it is today's chat, opened to the new tree by name
 * (`spec/ui/cutover.md` § The fence): the one realtime manager and its
 * channel topic (`useChatChannel`), the outbox that sends what was written
 * offline, the block list, and the read cursor. This draws them; it changes
 * none of them.
 */
export function Conversation({
  channel,
  back,
}: {
  channel: ChatChannel;
  /**
   * Where a back arrow before the title goes, when the conversation has the
   * middle to itself (a narrow window, R15Shell).
   */
  back?: { to: string; onBack: () => void };
}) {
  const channelId = channel.id;
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const chat = useChatChannel(channelId);
  const direct = isDirectChannel(channel);
  const title = direct
    ? conversationTitle(channel, viewerId, names.byId)
    : channel.name;
  // A channel's header counts who reads it; a group counts its own people.
  const members = useChannelMembers(channelId, { enabled: !direct });
  // Who `@` offers here and in a thread's reply (#6450 step 3d).
  const mentions = useComposerMentions(channelId);
  // Who moved in lately, as room tiles in the chapter's default channel
  // (Cutover 4.2, #6560): drawn from the house's `joined_at`, never stored.
  const house = useHouse({ enabled: channel.is_default === true });
  const movedIn = useMemo(
    () =>
      channel.is_default && house.data
        ? movedInArrivals(house.data.members)
        : undefined,
    [channel.is_default, house.data],
  );
  const other = channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
  // The hook's own callbacks are stable; the object around them is not, so
  // the rows' kit depends on these and not on it.
  const { nameFor, avatarFor, avatarTintFor } = names;
  const { react, unreact, retry, discard, setPinned } = chat;
  const queryClient = useQueryClient();

  // Under your last message in a one-to-one conversation, whether it was
  // read: the same server word the Messages list shows.
  const receipt = useReceipt(channel, viewerId);

  // The connection mark in the sidebar says how this conversation's link is.
  useReportOpenChatTransport(chat.connection);

  const { markRead, markUnread, stamped } = useReadCursor(channelId);
  const mark = useOpenMark(channelId, stamped);

  // What the member may do here.
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const canManage = can("channels:manage", permissions);
  const isAuditLog = channel.is_audit_log === true;
  const takesAnswers = channelTakesCardAnswers(channel);
  // Timed out or muted here (#8299): the composer gives way to a box that
  // says so, and posting, replying and reacting go with it, as the server
  // refuses them. A DM is never held. A channel closed to the member anyway
  // (read-only for their role, the audit log) keeps its own line, as on the
  // phone: the box would promise a composer when the time is up.
  const openToRole = !isAuditLog && (channel.can_post ?? !channel.is_read_only);
  const hold = useComposerHold(channel);
  const held = openToRole ? hold : null;
  const canPost = openToRole && !held;
  const canReply = channelAllowsReplies({
    can_post: canPost,
    is_read_only: channel.is_read_only,
  });
  const threads = channelAllowsThreads(channel);
  const threadRepliesOpen = channelAllowsThreadReplies({
    can_post: channel.can_post,
    is_read_only: channel.is_read_only,
    is_audit_log: isAuditLog,
  });
  const threadHeld = threadRepliesOpen ? hold : null;
  const canReplyInThread = threadRepliesOpen && !threadHeld;

  // The pane beside: a thread the address names, else the one asked for
  // from the header (Search, Pinned, the channel's details), else Members
  // where the member left it open. A channel opens with its members
  // (R6Chat); a group conversation, and any conversation in a narrow
  // window, only when asked.
  const params = useSearchParams();
  const router = useRouter();
  const go = useGoToConversation();
  const narrow = useWindowForm() !== "wide";
  // New or Frapp Intelligence is in the one column beside (#8548).
  const beside = useContext(PanelBesideContext);
  const shellPanel = useShellPanel();
  const hasMembers = channel.type !== "DM";
  const [membersShown, setMembersShown] = useMembersShown();
  const [membersHere, setMembersHere] = useState(false);
  // The pane asked for: one state, so anything that asks for a pane, or
  // gives the middle back, replaces another. A member's card is no pane: it
  // floats beside the name that opened it (`MemberPopout`).
  // A form a card opened (#7590 part 3b) is one of them too.
  // So is New event from a Find a time's Schedule (#7590).
  const [asking, setAsking] = useState<
    AskedPane | { form: OpenForm } | { schedule: FindTimeSchedule } | null
  >(null);
  // Bumped when a typed command fills a form, so the form opens on it.
  const [seeded, setSeeded] = useState(0);
  const asked = typeof asking === "string" ? asking : null;
  const form =
    typeof asking === "object" && asking && "form" in asking
      ? asking.form
      : null;
  const scheduling =
    typeof asking === "object" && asking && "schedule" in asking
      ? asking.schedule
      : null;
  const setAsked = setAsking;
  // The member opens a pane from the conversation: it takes the column
  // beside from the shell's panel, never the conversation's own room.
  const openAsked = useCallback(
    (pane: typeof asking) => {
      shellPanel?.close();
      setAsking(pane);
    },
    [setAsking, shellPanel],
  );
  const popout = useMemberPopout();
  const remembers = !narrow && !direct;
  // The card waiting in the box (#8187): kept with this conversation's
  // words while the member is elsewhere, shown when no reply, edit or
  // forward holds the box.
  const [waitingCard, setWaitingCard] = useWaitingCard<ComposerCard>(
    viewerId,
    channelId,
  );
  const openSide = sidePaneFor({
    threadId: params.get(CHAT_THREAD_PARAM),
    threads,
    hasMembers,
    membersShown: remembers ? membersShown : membersHere,
    asked,
    form,
    schedule: scheduling,
    channel: !direct,
  });
  // The shell's panel opened over a pane that was open here: that pane steps
  // out of sight and the conversation stays, since a member asks about what
  // they are reading. It is back when the panel closes. One that opens after
  // (a source in an answer, on a thread) takes the middle, back arrow and all.
  const openKey = openSide
    ? openSide.kind === "thread"
      ? `thread:${openSide.rootId}:${params.get(CHAT_MESSAGE_PARAM) ?? ""}`
      : openSide.kind
    : null;
  const [stepped, setStepped] = useState({
    beside,
    pane: null as typeof openKey,
  });
  if (stepped.beside !== beside)
    setStepped({ beside, pane: beside ? openKey : null });
  else if (stepped.pane !== null && stepped.pane !== openKey)
    setStepped({ beside, pane: null });
  const side = stepped.pane !== null ? null : openSide;
  // The waiting card's own form is open again (Edit poll): only its form
  // can open while a card waits, since the plus greys the rest.
  const cardFormOpen =
    waitingCard !== null && waitingCard.made && side?.kind === waitingCard.kind;
  const membersOpen = side?.kind === "members";
  const setMembers = (shown: boolean) =>
    remembers ? setMembersShown(shown) : setMembersHere(shown);
  // Opening is a step in history; closing goes Back over it when this tab
  // pushed it, as today's chat does, so Back never lands on the same page.
  // A thread takes the pane from a profile, which doesn't come back after.
  const openThread = useCallback(
    (message: ChatMessage) => {
      shellPanel?.close();
      setAsking((now) => (typeof now === "object" ? null : now));
      pushAddress({ [CHAT_THREAD_PARAM]: message.id });
    },
    [setAsking, shellPanel],
  );
  const closeThread = () => closeAddress(THREAD_PARAMS);
  // A header symbol opens its pane, and closes it when it is the one open.
  // Over a thread it takes the pane, and the thread closes.
  const ask = (kind: AskedPane) => {
    if (openSide?.kind !== "thread" && side?.kind === kind) {
      setAsked(null);
      return;
    }
    if (openSide?.kind === "thread") closeThread();
    openAsked(kind);
  };
  // The sidebar asked for one of this conversation's panes (#7833, #7899):
  // its right click's Channel details or Pinned messages. Open it here, over
  // a thread as the header would.
  const { paneAsked, paneOpened } = useOpenChannelDesk();
  const paneHere =
    paneAsked?.channelId === channel.id &&
    !(direct && paneAsked.pane === "details")
      ? paneAsked.pane
      : null;
  const [paneTaken, setPaneTaken] = useState<AskedPane | null>(null);
  if (paneHere !== paneTaken) {
    setPaneTaken(paneHere);
    if (paneHere) setAsked(paneHere);
  }
  useEffect(() => {
    if (!paneHere) return;
    if (params.get(CHAT_THREAD_PARAM)) closeAddress(THREAD_PARAMS);
    shellPanel?.close();
    paneOpened();
  }, [paneHere, paneOpened, params, shellPanel]);
  // An old link to one channel's settings (`/settings?channel=`, today's
  // Chat admin; #6450) lands here marked `pane=details`: the details open,
  // as the sidebar's Channel details opens them, and the one-shot mark
  // comes off the address, so a reload or Back doesn't open them again.
  const detailsMarked = !direct && params.get(PANE_MARK) === CHAT_DETAILS_PANE;
  const [markTaken, setMarkTaken] = useState(false);
  if (detailsMarked !== markTaken) {
    setMarkTaken(detailsMarked);
    if (detailsMarked) setAsked(CHAT_DETAILS_PANE);
  }
  useEffect(() => {
    if (detailsMarked) consumeAddressParam(PANE_MARK, CHAT_DETAILS_PANE);
  }, [detailsMarked]);
  const showMembers = () => {
    if (openSide?.kind === "thread") closeThread();
    openAsked(null);
    // The shell's panel closes for them, so this is the wide window's own
    // choice, and is remembered as it is there.
    if (beside && !direct) setMembersShown(true);
    else setMembers(true);
  };
  // Members a Block proved have left (the API's "not a member"), so Block
  // stops being offered for them, as today's chat does.
  const [departed, setDeparted] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markDeparted = useCallback(
    (userId: string) => setDeparted((held) => new Set(held).add(userId)),
    [],
  );
  const isMember = useMemo(
    () =>
      rosterMembership(
        {
          byId: names.byId,
          isPending: names.isPending,
          isError: names.isError,
        },
        departed,
      ),
    [names.byId, names.isPending, names.isError, departed],
  );

  const { thread, blockState, blockList } = useThreadBlockList(
    chat.messages,
    viewerId,
  );
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);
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

  // A loaded window whose every message was deleted draws no rows, so no
  // timeline is there to find the list short and read older ones: read them
  // here, page by page, until a message to draw arrives or the history runs
  // out, as the phone does (#7421).
  const onlyDeletedLoaded =
    rows.length === 0 && thread.heldCount === 0 && chat.messages.length > 0;
  const pageForDrawable =
    onlyDeletedLoaded &&
    chat.hasOlder &&
    !chat.isLoadingOlder &&
    !chat.olderError;
  const loadOlderForDrawable = chat.loadOlder;
  useEffect(() => {
    if (pageForDrawable) void loadOlderForDrawable();
  }, [pageForDrawable, loadOlderForDrawable]);
  const byId = useMemo(
    () => new Map(chat.messages.map((message) => [message.id, message])),
    [chat.messages],
  );

  const [target, setTarget] = useState<ComposerTarget | null>(null);
  const composerTarget: ComposerTarget | null =
    target ?? (waitingCard ? { kind: "card", card: waitingCard } : null);

  // `@Frapp` from this conversation's composer (#4713, #7370): the question
  // is asked, not sent, and its answer is drawn here for this member alone,
  // under the message that is newest now. Null for a member without Ask.
  const channelAsk = useChannelAsk(channelId);
  const newestKey = rows.at(-1)?.row.message.client_message_id ?? null;
  const composerAsk = useMemo(
    () =>
      channelAsk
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
    [channelAsk, direct, channel.name, newestKey],
  );
  // "Post for everyone here": checked from the turn, then waiting in the
  // strip until Send posts it, with what was written going after it.
  const askPostStage = useAskPostStage({
    channelId,
    store: useChannelAskStore(),
    dismiss: useDismissChannelTurn(),
  });
  useFailureToast(askPostStage.flow.failure, {
    track: "Post an Ask answer: failed",
    retry: askPostStage.flow.start,
  });
  const { askPost, cancel: cancelAskPost } = useAskPostInComposer({
    stage: askPostStage,
    target,
    setTarget,
    // Its own message, the draft left alone: `clearDraft` empties the box
    // once the answer has posted, whatever the note's tokens turned into.
    sendNote: (note, mentionPicks) =>
      void chat
        .send(note, { mentionPicks, keepDraft: true })
        .catch((error: unknown) =>
          errorToast({ line: failureLine(error, COMPOSER_WORDS.sendFailed) }),
        ),
    clearDraft: () => {
      chat.setDraft("");
      chat.setDraftPicks(NO_DRAFT_PICKS);
    },
  });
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
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  // The message Forward was picked on, while its picker asks where.
  const [forwarding, setForwarding] = useState<ForwardTarget | null>(null);
  const [closingPoll, setClosingPoll] = useState<ChatMessage | null>(null);
  const [closingCard, setClosingCard] = useState<ClosingCard | null>(null);
  const modules = useChapterModules();
  const { pollsGate } = modules;

  // The channel's next meeting (#7689): its card in the header, its pane
  // beside the chat, and a message onto its agenda. A channel's own
  // conversation only, where Calendar is on.
  const meeting = useChannelMeeting(channelId, {
    enabled: !direct && !isAuditLog && modules.isEnabled("events"),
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
  const openMeeting = useCallback(() => openAsked("meeting"), [openAsked]);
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
  const [reporting, setReporting] = useState<string | null>(null);
  const [reminding, setReminding] = useState<string | null>(null);

  // Going to one message: the one the address names as the conversation
  // opens, a pin, a search hit, a reply's quote.
  const drawnIds = useMemo(
    () => new Set(thread.rows.map((row) => row.message.id)),
    [thread.rows],
  );
  const { loadOlder, loadNewer } = chat;
  // Beside `thread=`, `message=` is a reply in that thread (#4975), which
  // this timeline never holds: the thread pane scrolls to it instead
  // (#7194), and takes it off the address once it has.
  const threadNamed = params.get(CHAT_THREAD_PARAM);
  const named = threadNamed ? null : params.get(CHAT_MESSAGE_PARAM);
  const threadSeek = threadNamed ? params.get(CHAT_MESSAGE_PARAM) : null;
  const threadSought = useCallback(
    (messageId: string) => consumeAddressParam(CHAT_MESSAGE_PARAM, messageId),
    [],
  );
  // The live read of who is signed in, not the id kept from the last
  // visit: until it answers, the rows may be the kept screenful.
  const liveViewerId = useViewerUserId();
  const jumping = useMessageJump({
    named,
    ready: liveViewerId !== null && !chat.isCatchingUp,
    messages: chat.messages,
    drawnIds,
    isLoading: chat.isLoading,
    // Only a conversation with nothing to show: rows are still gone to when
    // a later read of them failed.
    loadError: Boolean(chat.loadError) && chat.messages.length === 0,
    hasOlder: chat.hasOlder,
    isLoadingOlder: chat.isLoadingOlder,
    olderError: Boolean(chat.olderError),
    loadOlder,
    loadNewer,
  });
  const { jumpTo } = jumping;
  // A message the address names is gone to in the conversation, so in a
  // narrow window a pane asked for from the header gives the middle back
  // as the link arrives. Taken as it is first seen, here and not in an
  // effect, like the jump itself.
  const [namedSeen, setNamedSeen] = useState<string | null>(null);
  if (named !== namedSeen) {
    setNamedSeen(named);
    if (named && narrow) setAsked(null);
  }
  // From a pane: in a narrow window the pane covers the conversation, so it
  // gives the middle back first.
  const goTo = (messageId: string) => {
    if (narrow) setAsked(null);
    jumpTo(messageId);
  };
  const openHit = (hit: SearchHit) => {
    if (hit.channelId === channelId) goTo(hit.messageId);
    // Another conversation: its own address, with the message to go to. A
    // direct one named on `/chat` moves to Messages, as every link does.
    else go(chatDeepLink(hit));
  };

  const remind = useRemindMe(sayReminder);

  // The header's ⋯ (#7899): the same rows, order and questions as the
  // conversation's own right click in the sidebar and on Messages
  // (`useChannelRowMenus`), less what the header shows as symbols of its
  // own (a channel's Pinned).
  const group = channel.type === "GROUP_DM";
  const unreadCounts = sidebarUnreadCounts(useChannelUnreadCounts());
  const categories = useCategories().data;
  const headerMenu = useChannelRowMenus({
    onOpen: () => undefined,
    categories: (categories ?? []) as ChapterCategoryRow[],
    isUnread: (id) => (unreadCounts?.get(id)?.unreadCount ?? 0) > 0,
    // A row opens its pane; it never closes one.
    onDetails: () => (side?.kind === "details" ? undefined : ask("details")),
    onPinnedMessages: () =>
      side?.kind === "pinned" ? undefined : ask("pinned"),
    // A group's people, as its header has no Members symbol.
    onPeople: showMembers,
    conversations: {
      titleOf: () => title,
      // It has left the member's list: Messages shows the list again.
      onLeft: () => go(CONVERSATION_PATHS.direct, "replace"),
    },
    // New channel in its category belongs to the list, not one channel.
    omit: direct ? ["new-channel"] : ["pinned-messages", "new-channel"],
  });
  // Ask first (#8548), with this channel attached. A direct conversation has
  // none: the server reads no record for one.
  const askAbout = useAskAboutRow("channel", direct ? null : channelId);
  const channelRows = headerMenu.entriesFor(channel);
  const headerEntries: MenuEntry[] = askAbout
    ? [askAbout, "separator", ...channelRows]
    : channelRows;

  const authorName = useCallback(
    (message: Pick<ChatMessage, "sender_id" | "author_name">) =>
      resolveAuthorLabel(message, names.nameFor, null),
    [names.nameFor],
  );

  // Mention (#7590): `@Name ` at the end of the draft, with the member as
  // its pick, the body the `@` list would have written (today's Mention).
  // The draft is read when Mention is picked, not as the menu is built, so
  // typing doesn't rebuild every row's menu.
  const { draft, draftReady, setDraft, draftPicks, setDraftPicks } = chat;
  const draftNow = useRef({ draft, draftPicks });
  useEffect(() => {
    draftNow.current = { draft, draftPicks };
  }, [draft, draftPicks]);

  // The words New message was sent with: this conversation's first send,
  // or its next, through the same outbox as any other. They weren't written
  // in this composer, so a draft waiting in it is left alone. Taken once
  // the viewer is known, since a send without one queues nothing. If they
  // can't be queued they stay New message's kept draft, and go into this
  // composer too when it is empty (`sendFirstMessage`, #7064).
  const { send } = chat;
  useEffect(() => {
    if (!viewerId) return;
    const first = takeFirstMessage(channelId, viewerId);
    if (!first) return;
    void sendFirstMessage(first, {
      send,
      composerEmpty: () => !draftNow.current.draft.trim(),
      putInComposer: setDraft,
      toast: tellAs("conversation: line"),
    });
  }, [channelId, viewerId, send, setDraft]);

  const mentionSender = useCallback(
    (message: ChatMessage, name: string) => {
      const held = draftNow.current;
      const next = draftWithMention(held.draft, name);
      if (next === null || !message.sender_id) return;
      setDraft(next);
      setDraftPicks({
        ...held.draftPicks,
        people: withMentionPick(held.draftPicks.people, {
          user_id: message.sender_id,
          label: mentionPickLabel(name),
        }),
      });
    },
    [setDraft, setDraftPicks],
  );
  // Today's other rows on a message: Flag, the GIF star, Remove preview,
  // and Time out, Mute and Block on someone else's (#7590). An edit open in
  // the composer holds its field, so Mention waits until it closes.
  const extras = useMessageExtras({
    channel,
    viewerId,
    blockState,
    permissions,
    canManage,
    nameFor,
    isMember,
    onNotAMember: markDeparted,
    flag: chat.flag,
    removePreview: chat.removePreview,
    mention: canPost && target?.kind !== "edit" ? mentionSender : undefined,
  });
  const { extrasFor, flagOf } = extras;

  // Forward (#6524): the picker asks only where, and the message then waits
  // above that conversation's composer. Picked for another conversation, it
  // is held for the moment it takes to open (`staged-forward`); the
  // conversation is keyed by its channel, so this one takes it as it mounts.
  const waitToForward = (waiting: ForwardTarget) => {
    // The picker offers what `can_post` doesn't refuse; this conversation
    // has a composer only where the member may post. Where the two differ
    // there is nowhere for the message to wait, and it says so rather than
    // dropping it unseen.
    if (!canPost) {
      errorToast({ line: FORWARD_UNAVAILABLE_BODY });
      return;
    }
    const { sender_id, author_name } = waiting.preview;
    setTarget({
      kind: "forward",
      messageId: waiting.messageId,
      // A copy the member's block list hides isn't named either.
      name: forwardTargetNamesAuthor(waiting)
        ? authorName({ sender_id, author_name })
        : null,
      text: forwardTargetLine(waiting),
    });
  };
  // Taken in an effect, once: the names are read as it arrives.
  const takeForward = useRef(waitToForward);
  useEffect(() => {
    takeForward.current = waitToForward;
  });
  useEffect(() => {
    const waiting = takeStagedForward(channelId);
    if (waiting) takeForward.current(waiting);
  }, [channelId]);
  const startForward = useCallback(
    (message: ChatMessage) =>
      setForwarding(
        forwardTargetOf(message, true, blockState, viewerId) ?? null,
      ),
    [blockState, viewerId],
  );
  const forwardTo = (destination: ForwardDestination) => {
    const waiting = forwarding;
    setForwarding(null);
    if (!waiting) return;
    if (destination.id === channelId) {
      // Here: a thread covering the conversation gives the middle back.
      if (narrow && side) {
        if (side.kind === "thread") closeThread();
        setAsked(null);
        setMembers(false);
      }
      waitToForward(waiting);
      return;
    }
    stageForward(destination.id, waiting);
    go(chatAddress(destination.id, destination.direct ? "direct" : "channels"));
  };
  // A forward's Send: one key as written, the row into the timeline at
  // once (`useChannelPass`).
  const pass = useChannelPass(channelId);

  // A task, event, document or posted minutes sent here from its own menu
  // (#8187, Send in chat): picked there, it waits in this box as a card,
  // taken as the conversation mounts (`staged-card`). Where the member
  // can't post, it says so.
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
    const card = takeStagedCard(channelId);
    if (card) takeCard.current(card);
  }, [channelId]);
  useStagedWords(channelId, draftReady, {
    canPost,
    draft: () => draftNow.current.draft,
    setDraft,
    refuse: () => toast({ line: COMPOSER_CARD_WORDS.unavailable }),
  });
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
  // A document's "2 of 30 here can't open this": sending it never changes
  // who can, so the box says so before Send.
  const reach = useDocumentChannelReach(
    waitingCard?.kind === "document" ? waitingCard.recordId : null,
    channelId,
  ).data;
  // An event's "Zach isn't invited, so it shows as a private event." (#8279),
  // with Invite for a sender who may add them.
  const sharedEventId = sharedEventIdOf(waitingCard);
  const eventReach = useEventChannelReach(sharedEventId, channelId).data;
  const eventNotice = eventReachNotice(eventReach, people.nameOf);
  const [inviting, setInviting] = useState(false);
  const cardWarn = waitingCardWarn({
    card: waitingCard,
    event: eventNotice,
    document: reach,
    onInvite: () => setInviting(true),
  });

  const startReply = useCallback(
    (message: ChatMessage) =>
      setTarget(
        replyTarget(message, authorName(message), people.authorOf(message)),
      ),
    [authorName, people, setTarget],
  );

  const menuOf = useCallback(
    (
      message: ChatMessage,
      photos?: readonly ViewerImage[],
      pressedFileId?: string | null,
    ) => {
      // The rules both apps share (#6997), Copy text's masking among them.
      const { actions, copyText, rows } = messageMenuInputFor(
        message,
        viewerId,
        {
          isMember,
          canReply,
          canPost,
          canManageChannel: canManage,
          inAuditLog: isAuditLog,
          blockState,
          threads,
          forwardIn: "rare",
        },
      );
      if (!actions.canOpen) return [];
      const more = extrasFor(message, actions);
      // A sign-up, form or Find a time its poster or a channel manager may
      // close early (#7590), where the conversation takes answers, as Close
      // poll is offered. Nothing in the audit log is closed.
      const closeCard =
        !isAuditLog && takesAnswers
          ? closableCardKind(message, viewerId, Date.now(), canManage)
          : null;
      // In a direct conversation too, Pin is offered as today (Paul,
      // 2026-12-03, #6450): its pinned list opens from its three dots.
      return messageMenu({
        ...more,
        ...rows,
        actions,
        copyText,
        // Download (#7567): the photos of a message that is still there.
        photos: message.is_deleted ? [] : photos,
        pressedFileId,
        sentAt: message.created_at,
        canClosePoll:
          !isAuditLog &&
          takesAnswers &&
          closablePoll(message, viewerId, {
            pollsGate,
            canManageChannels: canManage,
          }),
        closeCard,
        // The channel's next meeting takes any message that has words and
        // isn't on its agenda yet, until the meeting is over (#7689). Read
        // the clock lazily when the menu opens so 30s ticks never rebuild kit.
        canAddToAgenda:
          !!meeting &&
          canAddMessageToAgenda(meeting, new Date(), message, copyText),
        on: {
          ...more.on,
          addToAgenda: () => addToAgenda(message),
          reply: () => startReply(message),
          thread: () => openThread(message),
          edit: () => setTarget(editTargetFor(message)),
          copyText: () =>
            copyWords(
              copyText ?? "",
              MESSAGE_MENU_WORDS.copied,
              "Copy message",
            ),
          togglePinned: () =>
            void setPinned(message.id, !message.is_pinned).catch(
              () => undefined,
            ),
          markUnread: () => markUnread(message.id),
          copyLink: () => copyLink(channelId, message.id),
          remind: (at) => remind(message.id, at),
          remindPick: () => setReminding(message.id),
          report: () => setReporting(message.id),
          delete: () => setDeleting(message),
          closePoll: () => setClosingPoll(message),
          closeCard: closeCard
            ? () => setClosingCard({ message, kind: closeCard })
            : undefined,
          forward: () => startForward(message),
        },
      });
    },
    [
      meeting,
      addToAgenda,
      extrasFor,
      startForward,
      pollsGate,
      remind,
      viewerId,
      isMember,
      canReply,
      canPost,
      canManage,
      isAuditLog,
      blockState,
      takesAnswers,
      setPinned,
      markUnread,
      channelId,
      threads,
      openThread,
      startReply,
      setTarget,
      setDeleting,
      setReporting,
    ],
  );

  // The plus's Poll, Event and Task (#6450 step 3c): the board's rows,
  // greyed and left out by the shared model, each opening its form in the
  // pane beside. Opening one over a thread takes the pane, as the header's
  // panes do; its draft waits while anything else holds the pane.
  const { isOffline } = useNetwork();
  const sendLater = useComposerSendLater(channelId, isOffline);
  const keptKinds = useKeptCreateKinds(viewerId, channelId);
  const create: ComposerCreate = {
    context: {
      rows: PLUS_MENU_CREATE_ROWS,
      forms: plusCreateForms(permissions, permissionsRead.isError),
      moduleStatus: modules.status,
      isModuleEnabled: modules.isEnabled,
      offline: isOffline,
      // Read only by the footer, which the new plus doesn't draw.
      roleRetryHint: "",
    },
    drafts: keptKinds,
    onOpen: (kind, seed) => {
      // A typed command's details fill the form (#7873), as today's chat
      // fills it: kept as the form's draft, and the form opened afresh.
      if (seed !== undefined) {
        keepCreateDraft(viewerId, channelId, kind, seed);
        setSeeded((count) => count + 1);
      }
      if (openSide?.kind === "thread") closeThread();
      openAsked(kind);
    },
  };

  // Slash commands (#7873): run as today's web chat runs them, through the
  // same dispatch, `/announce` into the chapter's announcements channel and
  // `@member` read against the roster.
  const channelsRead = useChannels();
  const announcements = useMemo(
    () =>
      Array.isArray(channelsRead.data)
        ? announcementsChannelOf(
            channelsRead.data as {
              id: string;
              name: string;
              type: string;
              is_read_only?: boolean | null;
              can_post?: boolean | null;
            }[],
          )
        : undefined,
    [channelsRead.data],
  );
  const roster = useChapterRoster();
  const resolveMember = useMemo(
    () => rosterResolver(roster.data),
    [roster.data],
  );
  const { dispatchSlash } = chat;
  const slash: ComposerSlash = {
    gate: {
      offline: isOffline,
      moduleStatus: modules.status,
      isModuleEnabled: modules.isEnabled,
      canAnnounce: announcements?.can_post !== false,
      permissions,
    },
    resolveMember,
    run: async (command, args) => {
      let result: DispatchResult;
      try {
        result = await dispatchSlash(
          command,
          args,
          announcements?.id ?? null,
          resolveMember,
        );
      } catch (error) {
        // `/poll` and `/announce` reject when the outbox refuses the row:
        // nothing went, so it reads as not run, and is reported.
        Sentry.captureException(error, {
          tags: { slash_command: command.name },
        });
        result = { ok: false };
      }
      const outcome = slashRunOutcome(result, command);
      if (outcome.failure !== null) return outcome;
      if (outcome.lasting)
        toast({
          line: outcome.lasting,
          track: "conversation: lasting",
          lasting: true,
        });
      return null;
    },
  };

  // The album offer under a burst of the member's own photos (#6462): a
  // channel's own conversation only, never a thread, a pin or a search hit.
  // Shared with the phone's channel (`useAlbumOffer`).
  const album = useAlbumOffer({
    channelId,
    messages: chat.messages,
    viewerId,
    enabled: !direct && !isAuditLog,
    canKeep: canManage,
    toast,
    // Photos' own address, which the new Photos serves (#7694).
    openAlbum: (albumId) => router.push(albumAddress(albumId)),
  });
  const albumOffer = album.offer;

  const memberCount = members.data ? (members.data as unknown[]).length : null;
  // Who can read it, for a poll's "24 of 47 voted": a channel's readers, a
  // direct conversation's own people.
  const readers = direct ? (channel.member_ids?.length ?? null) : memberCount;
  const { act: answer } = chat;

  // Who this conversation's `@` words could have addressed, for its chips.
  const mentionTargets = useMentionTargets();
  // A name, face or chip in the conversation (or a thread beside it) opens
  // the member's card to its right; the pane beside stays as it was.
  const { open: openPopout } = popout;
  const openProfile = useCallback(
    (userId: string, anchor: HTMLElement) =>
      openPopout({ userId, anchor, side: "right" }),
    [openPopout],
  );
  // A row of the member list opens it to the list's left, over the
  // conversation (Paul, 2026-12-17).
  const openMember = useCallback(
    (userId: string, anchor: HTMLElement) =>
      openPopout({ userId, anchor, side: "left" }),
    [openPopout],
  );
  // Read when a card is pressed: the rows' kit must not change with the
  // address, or every message is drawn again on each move.
  const threadOpen = useRef(false);
  useEffect(() => {
    threadOpen.current = threadNamed !== null;
  }, [threadNamed]);
  // A form card's Fill or Responses takes the pane.
  const openForm = useCallback(
    (message: ChatMessage, view: OpenForm["view"]) => {
      if (threadOpen.current) closeAddress([CHAT_THREAD_PARAM]);
      openAsked({ form: { message, view } });
    },
    [openAsked],
  );
  // Gives the pane back: one function, so a pane that leaves by itself (a
  // form deleted while it is open) calls it once.
  const closeAsked = useCallback(() => setAsking(null), [setAsking]);
  // A Find a time's Schedule (#6335, #7590): New event filled in from the
  // card and that time takes the pane as a profile does, from a thread too.
  const scheduleFindTime = useCallback(
    (message: ChatMessage, optionId: string) => {
      const schedule = findTimeSchedule(message, optionId);
      if (!schedule) return;
      if (threadOpen.current) closeAddress([CHAT_THREAD_PARAM]);
      openAsked({ schedule });
    },
    [openAsked],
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
  // (`OverBackgroundContext` says why).
  const background = useConversationBackground(channel);
  // Today's "1 important message" (#4186), over the top of the messages.
  const important = useImportantMessages(
    channelId,
    chat.isLoading ? undefined : chat.messages,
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
      canReply,
      startReply,
      canReact: canReply,
      toggleReaction: (message, emoji) => {
        const reactors = message.reactions[reactionActionType(emoji)] ?? [];
        const mine = !!viewerId && reactors.includes(viewerId);
        void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
      },
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => void discard(message.client_message_id),
      openThread: threads ? openThread : null,
      jumpTo,
      // Nothing in the audit log or an archived conversation is answered
      // (the server refuses it too, #5388).
      act:
        isAuditLog || !takesAnswers
          ? null
          : (message, actionType, payload) =>
              void answer(message.id, actionType, payload),
      memberCount: readers,
      agenda,
      flagOf,
      openForm,
      scheduleFindTime,
    }),
    [
      agenda,
      flagOf,
      openForm,
      scheduleFindTime,
      viewerId,
      density,
      blockState,
      menuOf,
      canReply,
      startReply,
      react,
      unreact,
      retry,
      discard,
      threads,
      openThread,
      jumpTo,
      isAuditLog,
      takesAnswers,
      answer,
      readers,
      people,
      quotes,
      openProfile,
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
      flair: kit.flair,
      density: kit.density,
      isMember,
      canManage,
      canReply: canReplyInThread,
      canPost,
      held: threadHeld,
      isAuditLog,
      react,
      unreact,
      edit: (id, text, root, picks, roles) =>
        editRow(id, text, root, picks, roles),
      remove: (id, root) => deleteRow(id, root),
      setPinned: (id, pinned) => setPinned(id, pinned),
      copy: (text, done) => copyWords(text, done, "Copy message"),
      copyLink: (messageId) => copyLink(channelId, messageId),
      remind,
      remindPick: setReminding,
      report: setReporting,
      act: kit.act ? answer : null,
      memberCount: readers,
      closePoll: (id, root) => closePoll(id, root),
      closeCard: (id, root, kind) => closeCardRow(id, root, kind),
      scheduleFindTime,
      openForm,
      forward: startForward,
      mentions,
      extrasFor,
      flagOf,
    }),
    [
      extrasFor,
      flagOf,
      startForward,
      viewerId,
      kit.authorOf,
      kit.nameOf,
      openProfile,
      kit.mentionedIn,
      kit.forwardOf,
      kit.flair,
      kit.density,
      isMember,
      canManage,
      canReplyInThread,
      canPost,
      threadHeld,
      isAuditLog,
      react,
      unreact,
      editRow,
      deleteRow,
      setPinned,
      channelId,
      remind,
      kit.act,
      answer,
      readers,
      closePoll,
      closeCardRow,
      scheduleFindTime,
      openForm,
      mentions,
    ],
  );

  const otherLine = other ? presence.lineOf(other) : null;

  // In a narrow window the pane beside takes the conversation's place, and
  // its back arrow returns to it.
  const heading = direct ? title : `# ${title}`;
  const backToConversation = narrow
    ? {
        to: heading,
        onBack: () =>
          side?.kind === "thread"
            ? closeThread()
            : side?.kind === "members"
              ? setMembers(false)
              : setAsked(null),
      }
    : undefined;
  // The pinned messages the conversation holds: the pinned list is read
  // again when someone pins or unpins while it is open.
  const loadedPins = useMemo(
    () =>
      chat.messages
        .filter((message) => message.is_pinned && !message.is_deleted)
        .map((message) => message.id)
        .join(","),
    [chat.messages],
  );
  // Links the event a Schedule made to its card (`scheduleFindTime` toasts
  // its own refusal). One made whose answer lost its id stands on the
  // calendar unlinked, and says so; a create whose answer was lost said
  // already that it may exist.
  const linkScheduled = (
    link: FindTimeScheduleLink,
    eventId: string | null,
    name: string,
  ) => {
    if (eventId) {
      void chat.scheduleFindTime({ ...link, eventId }).catch(() => undefined);
    } else if (name) {
      errorToast({
        line: toastLine(
          FIND_TIME_LINK_FAILED_TITLE,
          findTimeNotLinkedLine(name),
        ),
        track: "conversation: toast line",
      });
    }
  };
  const sidePane =
    side?.kind === "thread" ? (
      <ThreadPane
        key={side.rootId}
        channelId={channelId}
        name={title}
        direct={direct}
        rootId={side.rootId}
        heldRoot={byId.get(side.rootId) ?? null}
        tools={threadTools}
        seek={threadSeek}
        onSought={threadSought}
        onClose={closeThread}
        back={backToConversation}
      />
    ) : side?.kind === "members" ? (
      <MembersPane
        onOpenMember={openMember}
        openId={popout.target?.side === "left" ? popout.target.userId : null}
        channelId={channelId}
        title={group ? CONVERSATION_MENU_WORDS.people : undefined}
        onClose={() => setMembers(false)}
        back={backToConversation}
      />
    ) : side?.kind === "search" ? (
      <SearchPane
        channelId={channelId}
        name={title}
        direct={direct}
        onOpen={openHit}
        onClose={() => setAsked(null)}
        back={backToConversation}
      />
    ) : side?.kind === "links" ? (
      <LinksPane
        channelId={channelId}
        onClose={() => setAsked(null)}
        back={backToConversation}
      />
    ) : side?.kind === "pinned" ? (
      <PinnedPane
        channelId={channelId}
        loadedPins={loadedPins}
        canManage={canManage}
        isAuditLog={isAuditLog}
        onGo={goTo}
        onUnpin={(messageId) =>
          void setPinned(messageId, false)
            .then(() =>
              // The row leaves the list: say so, with the way back.
              toast({
                line: SIDE_PANE_WORDS.unpinned,
                action: {
                  label: TOAST_UNDO_WORD,
                  // Said when it lands: Ctrl+Z can run it from anywhere.
                  onAction: () =>
                    void setPinned(messageId, true)
                      .then(() => toast({ line: SIDE_PANE_WORDS.repinned }))
                      .catch(() => undefined),
                },
              }),
            )
            .catch(() => undefined)
        }
        onClose={() => setAsked(null)}
        back={backToConversation}
      />
    ) : side?.kind === "poll" ||
      side?.kind === "event" ||
      side?.kind === "task" ? (
      <CreatePane
        key={`${channelId}:${side.kind}:${seeded}:${cardFormOpen ? "edit" : "new"}`}
        kind={side.kind}
        channelId={channelId}
        viewerId={viewerId}
        stage={(card) => setWaitingCard(card)}
        editing={cardFormOpen ? waitingCard?.draft : undefined}
        posts={{
          poll: (poll) => chat.sendPoll(channelId, poll),
          event: (input) => chat.postEvent(channelId, input),
          task: (input) => chat.postTask(channelId, input),
          findTime: (card) => chat.sendFindTime(channelId, card),
        }}
        onClose={() => setAsked(null)}
        back={backToConversation}
      />
    ) : side?.kind === "schedule" ? (
      <NewEventPane
        key={side.schedule.template.key}
        template={{ ...side.schedule.template, track: chat.trackEventCard }}
        viewerId={viewerId}
        onClose={closeAsked}
        onCreated={(eventId, name) => {
          closeAsked();
          linkScheduled(side.schedule.link, eventId, name);
        }}
        back={backToConversation}
      />
    ) : side?.kind === "form" ? (
      <FormPagePane
        // The conversation's live copy, so a close or a delete reaches it.
        live={byId.get(side.message.id)}
        pressed={side.message}
        view={side.view}
        onClose={closeAsked}
        back={backToConversation}
      />
    ) : side?.kind === "meeting" ? (
      // A meeting that ended while its pane was open leaves with it.
      meeting ? (
        <MeetingPane
          key={meeting.id}
          eventId={meeting.id}
          onClose={() => setAsked(null)}
          back={backToConversation}
        />
      ) : null
    ) : side?.kind === "details" ? (
      <DetailsPane
        channel={channel}
        canManage={canManage}
        canLockDisplay={canSetChannelDisplayLock(
          channel,
          viewerId,
          permissions,
        )}
        canSetBackground={canSetChannelBackground(channel, permissions)}
        onSeeMembers={showMembers}
        onSeeList={setAsked}
        onClose={() => setAsked(null)}
        back={backToConversation}
      />
    ) : null;

  const dialogs = (
    <>
      <DeleteMessageDialog
        message={deleting}
        onClose={() => setDeleting(null)}
        onDelete={(message) =>
          void chat.delete(message.id).catch(() => undefined)
        }
      />
      <ClosePollDialog
        message={closingPoll}
        onClose={() => setClosingPoll(null)}
        onConfirm={(message) =>
          void chat
            .closePoll(message.id, message.thread_root_id)
            .catch(() => undefined)
        }
      />
      <CloseCardDialog
        closing={closingCard}
        onClose={() => setClosingCard(null)}
        onConfirm={({ message, kind }) =>
          void chat
            .closeCard(message.id, message.thread_root_id, kind)
            .catch(() => undefined)
        }
      />
      <ReportDialog messageId={reporting} onClose={() => setReporting(null)} />
      {sharedEventId && eventReach ? (
        <EventInviteDialog
          open={inviting && eventNotice !== null}
          onClose={() => setInviting(false)}
          eventId={sharedEventId}
          eventName={waitingCard?.face.title ?? ""}
          reach={eventReach}
          nameOf={people.nameOf}
        />
      ) : null}
      {extras.node}
      <ForwardPicker
        open={forwarding !== null}
        viewerId={viewerId}
        onPick={forwardTo}
        onClose={() => setForwarding(null)}
      />
      {headerMenu.dialogs}
      <MakeAlbumDialog
        channelId={channelId}
        burst={album.making}
        onClose={album.closeDialog}
        onMade={album.onMade}
      />
      <RemindDialog
        open={reminding !== null}
        onClose={() => setReminding(null)}
        onPick={(at) => {
          if (reminding) remind(reminding, at);
          setReminding(null);
        }}
      />
    </>
  );

  // Narrow, the pane beside takes the middle and the conversation waits
  // hidden under it, so going back finds the timeline where it was.
  const covered = narrow && sidePane !== null;

  // Who is typing, under the last message (or the empty line), less anyone
  // the viewer blocked. A one-to-one conversation's header already names
  // the typist, so its row shows the face and dots alone.
  const typing = (
    <TypingRow
      typingUsers={chat.typingUsers}
      blockState={blockState}
      viewerId={viewerId}
      named={channel.type !== "DM"}
    />
  );

  return (
    // Around the timeline and the thread or pinned list beside it, so every
    // row reads its `@` words against the same names (#7602).
    <MentionChipTargetsContext.Provider value={mentionTargets}>
      <Pane ref={pane} aria-label={title} hidden={covered}>
        <PaneHeader
          title={direct ? title : `# ${title}`}
          lead={
            back || other || group ? (
              <>
                {back ? (
                  <IconButton
                    label={backLabel(back.to)}
                    word={CONTROL_WORDS.back}
                    onClick={back.onBack}
                    className="fr:-ml-2.5"
                  >
                    <S.back aria-hidden="true" />
                  </IconButton>
                ) : null}
                {other ? (
                  <Face
                    name={title}
                    src={names.avatarFor(other)}
                    tint={names.avatarTintFor(other)}
                    size="medium"
                    away={awayWordOf(presence, other)}
                  />
                ) : null}
                {group ? (
                  // A group's first faces, overlapping (R15Messages): the
                  // title beside them already names the people.
                  <span className="fr:flex fr:-space-x-2" aria-hidden="true">
                    {(channel.member_ids ?? [])
                      .filter((id) => id !== viewerId)
                      .slice(0, GROUP_FACES_SHOWN)
                      .map((id) => (
                        <Face
                          key={id}
                          name={nameFor(id)}
                          src={avatarFor(id)}
                          tint={avatarTintFor(id)}
                          size="medium"
                          className="fr:ring-2 fr:ring-pane"
                        />
                      ))}
                  </span>
                ) : null}
              </>
            ) : undefined
          }
          meta={
            other
              ? (otherLine ?? undefined)
              : group
                ? CONVERSATION_MENU_WORDS.peopleCount(
                    (channel.member_ids ?? []).length,
                  )
                : memberCount !== null
                  ? CHANNEL_VIEW_WORDS.memberCount(memberCount)
                  : undefined
          }
          // R6Chat's order: Search, Pinned, Members, then the three dots.
          // A direct conversation has Search and the three dots (R6DMs),
          // which hold its people and its pinned list.
          panes={
            <>
              {meeting ? (
                <MeetingHeaderCard
                  meeting={meeting}
                  pressed={side?.kind === "meeting"}
                  onPress={() => ask("meeting")}
                />
              ) : null}
              <IconButton
                label={SIDE_PANE_WORDS.search}
                aria-pressed={side?.kind === "search"}
                onClick={() => ask("search")}
              >
                <S.search aria-hidden="true" />
              </IconButton>
              {direct ? null : (
                <IconButton
                  label={SIDE_PANE_WORDS.pinned}
                  aria-pressed={side?.kind === "pinned"}
                  onClick={() => ask("pinned")}
                >
                  <S.pin aria-hidden="true" />
                </IconButton>
              )}
              {hasMembers && !direct ? (
                <IconButton
                  label={SIDE_PANE_WORDS.members}
                  aria-pressed={membersOpen}
                  onClick={() =>
                    membersOpen ? setMembers(false) : showMembers()
                  }
                >
                  <S.people aria-hidden="true" />
                </IconButton>
              ) : null}
              <MoreMenu
                label={
                  direct ? CONVERSATION_MENU_WORDS.more : moreLabel(heading)
                }
                entries={headerEntries}
              />
            </>
          }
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
        {/* Once, after Welcome back in a new browser (#6564). */}
        <SignedInCard
          hidden={
            jumping.notice !== null ||
            (important.total > 0 && important.next !== null)
          }
        />
        {/* The channel's background behind its messages (#3973); the
            stage above it is positioned, so it paints over the background. */}
        <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
          <ChatBackground background={background} />
          <OverBackgroundContext.Provider value={background !== null}>
            <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
              {chat.loadError && chat.messages.length === 0 ? (
                <div className="fr:flex fr:flex-1 fr:items-center fr:justify-center fr:px-pane-pad">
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
              ) : (chat.isLoading && chat.messages.length === 0) ||
                (onlyDeletedLoaded && chat.hasOlder && !chat.olderError) ? (
                <ConversationSkeleton />
              ) : rows.length === 0 && thread.heldCount === 0 ? (
                <div className="fr:flex fr:flex-1 fr:flex-col fr:justify-end fr:gap-3 fr:px-pane-pad fr:pb-4">
                  <EmptyLine>{CHANNEL_VIEW_WORDS.empty}</EmptyLine>
                  {/* Someone writing the first message still shows. */}
                  {typing}
                </div>
              ) : (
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
                  hasOlder={chat.hasOlder}
                  // A window whose read messages were all deleted since still holds
                  // the cursor: the "New" line never pages history for it (today's
                  // guard). Scrolling up still pages on.
                  olderMayHoldCursor={
                    chat.hasOlder && !loadedReachesCursor(chat.messages, mark)
                  }
                  isLoadingOlder={chat.isLoadingOlder}
                  olderError={Boolean(chat.olderError)}
                  loadOlder={() => void chat.loadOlder()}
                  landing={jumping.landing}
                  jumping={jumping.active}
                  movedIn={movedIn}
                  askPost={channelAsk ? askPostStage : null}
                  onVisibleMessages={important.reportVisible}
                  dayHidden={
                    jumping.notice !== null ||
                    (important.total > 0 && important.next !== null)
                  }
                  footer={typing}
                />
              )}
            </div>
          </OverBackgroundContext.Provider>
        </div>
        {isAuditLog ? null : <ScheduledLine channelId={channelId} />}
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
            onCancelTarget={() =>
              target?.kind === "ask" ? cancelAskPost() : setTarget(null)
            }
            card={{
              editing: cardFormOpen,
              warn: cardWarn,
              onEdit: () => {
                if (!waitingCard) return;
                const kind = waitingCard.kind;
                if (!waitingCard.made) {
                  openSentItem(waitingCard);
                  return;
                }
                if (kind === "poll" || kind === "event" || kind === "task") {
                  if (openSide?.kind === "thread") closeThread();
                  openAsked(kind);
                }
              },
              onRemove: () => {
                if (cardFormOpen) setAsked(null);
                setWaitingCard(null);
              },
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
                    track: "conversation: answer warning",
                    lasting: true,
                  });
                }
                setWaitingCard(null);
              },
              // A GIF from the plus waits as a card, to go with words.
              onStageGif: (gif) => setWaitingCard(gifComposerCard(gif)),
            }}
            ask={composerAsk}
            askPost={askPost}
            onTyping={chat.emitTyping}
            onSend={(text, attachments, mentionPicks, rolePicks) => {
              const replyToId =
                target?.kind === "reply" ? target.messageId : undefined;
              setTarget(null);
              void chat
                .send(text, { replyToId, attachments, mentionPicks, rolePicks })
                .catch((error: unknown) =>
                  errorToast({
                    line: failureLine(error, COMPOSER_WORDS.sendFailed),
                    track: "conversation: send refused",
                  }),
                );
            }}
            uploadTo={channelId}
            dropZone={pane}
            // A GIF goes as its own message, a reply when one is staged.
            onSendGif={(gif) => {
              const replyToId =
                target?.kind === "reply" ? target.messageId : null;
              if (replyToId) setTarget(null);
              void chat.sendGif(gif, { replyToId }).catch((error: unknown) =>
                errorToast({
                  line: failureLine(error, COMPOSER_WORDS.gifFailed),
                  track: "conversation: GIF refused",
                }),
              );
            }}
            onSaveEdit={(messageId, text, mentionPicks, rolePicks) =>
              chat.edit(messageId, text, null, mentionPicks, rolePicks)
            }
            // A failure rejects: the composer keeps what waits and the
            // note, and says why under the field. The message leaving the box is all a
            // screen reader would otherwise get.
            onForward={async (messageId, note, mentionPicks) => {
              await pass.forward(messageId, note, mentionPicks);
              toast({ line: FORWARD_DONE_ANNOUNCEMENT });
            }}
            // A forward, or a task, event or shared card, has no outbox to
            // wait in.
            hold={
              isOffline && target?.kind === "forward"
                ? COMPOSER_WORDS.forwardOffline
                : isOffline && !target && waitingCard
                  ? composerCardOfflineHold(waitingCard)
                  : null
            }
            create={create}
            mentions={mentions}
            draftPicks={chat.draftPicks}
            onDraftPicksChange={chat.setDraftPicks}
            sendLater={sendLater}
            slash={slash}
          />
        ) : held ? (
          <ComposerHeld hold={held} />
        ) : (
          <ComposerClosed
            line={
              isAuditLog
                ? AUDIT_LOG_COMPOSER_NOTE
                : COMPOSER_WORDS.readOnly(title)
            }
          />
        )}
      </Pane>
      {sidePane}
      <MemberPopout target={popout.target} onClose={popout.close} />
      {dialogs}
    </MentionChipTargetsContext.Provider>
  );
}

/** An album's address on Photos (`spec/ui/web-dashboard/README.md` § Addresses). */
function albumAddress(albumId: string): string {
  return `/photos?album=${encodeURIComponent(albumId)}`;
}

/** How many faces stand before a group conversation's name (R15Messages). */
const GROUP_FACES_SHOWN = 3;

/** Copies a message's link: it opens the conversation at that message. */
function copyLink(channelId: string, messageId: string) {
  copyWords(
    `${window.location.origin}${chatDeepLink({ channelId, messageId })}`,
    MESSAGE_MENU_WORDS.linkCopied,
    "Copy message link",
  );
}
