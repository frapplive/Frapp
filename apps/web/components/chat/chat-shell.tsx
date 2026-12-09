"use client";

import { describeLoadFailure } from "@repo/hooks/error-copy";
import {
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  CHANNELS_ROLE_REFUSAL_TITLE,
  channelsRoleRefusalBody,
  isRoleRefusal,
} from "@repo/chat-core/channels-refused-copy";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import { MembersGlyph } from "./chat-glyphs";
import { ChannelMemberList } from "./channel-member-list";
import { channelDescription } from "@repo/hooks/channel-start";
import { isSettingsChannel } from "@repo/hooks/channel-access";
import { memberLabel } from "@repo/hooks/display-names";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { ChannelHeaderTitle } from "./channel-header-title";
import { ChannelStart } from "./channel-start";
import { ErrorState } from "@/components/shared/async-states";
import {
  canHideConversation,
  directChannelDisplayName,
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_CONFIRM_BODY,
  HIDE_CONVERSATION_FAILED_BODY,
  HIDE_CONVERSATION_FAILED_TITLE,
  hideConversationConfirmTitle,
  otherMemberId,
  useGetOrCreateDm,
  useLeaveChannel,
  useChannelNotificationPreferences,
  claimViewedChannel,
  useChannelUnreadCounts,
  useChannelLatestMessages,
  useNowDate,
  useChannels,
  useChapterScope,
  useSetChannelNotificationLevel,
  canSetChannelBackground,
  useChatBackground,
  useChapterChatBackground,
  useSetChannelBackground,
  chatBackgroundErrorCopy,
  useMarkChannelRead,
  adoptStampArrival,
  newMessagesMark,
  readArrival,
  readStampArrival,
  type UnreadArrival,
  useCategories,
  useChapterRoster,
  useMemberDisplayNames,
  useMemberThreads,
  useRosterCatchUp,
  useMentionRoles,
  useMyPermissions,
  useMyChatTimeout,
  useBookmarks,
  useBookmarkedMessageIds,
  useScheduleMessage,
  useBookmarkMessage,
  useUnbookmarkMessage,
  resolveAuthorLabel,
  resolveAuthorName,
  SIDEBAR_SAVE_FAILED_BODY,
  SIDEBAR_SAVE_FAILED_TITLE,
  quietsPlainUnread,
  sidebarMutedChannelIds,
  sidebarUnreadCounts,
  unreadStylingMutedIds,
  useSetChannelPinned,
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  landingChannelId,
  lastChannelLandingId,
  canSetChannelDisplayLock,
  useSetChannelDisplayLock,
  useReorderCategories,
  useReorderChannels,
  useImportantMessages,
  useAiSurfaces,
  gifToSend,
  useGifAvailability,
  useSetMessageReminder,
  memberFallbackLabel,
  unreadThreadCount,
} from "@repo/hooks";
import { reminderSetDescription } from "@repo/hooks/use-message-reminders";
import { sidebarThreadsByChannel } from "@repo/chat-core/threads";
import { setChannelLocked, syncLockedChannels } from "@repo/chat-core/density";
import { typingLabel } from "@repo/chat-core/typing-label";

import { attachmentRequestBody } from "@repo/chat-core/adapters";
import {
  channelPreviewLine,
  conversationReadStatus,
  NO_MESSAGES_PREVIEW,
} from "@repo/chat-core/channel-preview";
import { formatConversationTime, formatTimestampFull } from "@repo/formatting";
import { TypingLine } from "./typing-line";
import {
  CREATE_CARD_WORDS,
  replyAskRefusal,
  can,
  canAll,
  canCreateChannel,
  channelLevelSource,
  isAnnouncementChannel,
  CHAT_CATCH_UP_OFFER_AT,
  chatCatchUpOfferLine,
  type ChatCatchUpPoint,
  isDirectChannel,
  type MentionCandidate,
  type MentionChipTargets,
  SECTION_NAMES,
  seasonalChapterDefault,
  spacedMentionNames,
} from "@repo/validation";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { ChevronLeft, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import {
  persistMembersHidden,
  WIDE_CHAT_QUERY,
} from "@/lib/chat/members-panel";
import { useMediaQuery } from "@/lib/use-media-query";
import { IconButton } from "@/components/ui/icon-button";
import { PanelCloseButton } from "@/components/layout/tool-page-header";
import { useNewIntent } from "@/components/layout/new-intent";

import {
  CHANNEL_LIST_BODY_ATTRIBUTE,
  useChannelListSlot,
} from "@/components/layout/channel-list-slot";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { asArray, cn } from "@/lib/utils";
import { DmSearch } from "./dm-search-dialog";
import { useRouter } from "next/navigation";
import { channelSettingsPath } from "@/lib/settings/settings-paths";
import {
  CHAT_CHANNEL_PARAM,
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
  chatDeepLink,
} from "@/lib/chat/chat-links";
import {
  addressWith,
  closeAddress,
  consumeAddressParam,
  pushAddress,
  replaceAddress,
  replacePushedCopy,
} from "@/lib/address/address";
import {
  MESSAGES_ROUTE,
  isMessagesRoute,
} from "@/components/layout/shell-layout";
import { useThreadUnread } from "@/lib/chat/use-thread-unread";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import {
  useMaskedRefresh,
  useThreadBlockList,
} from "@/lib/chat/use-thread-block-list";
import { readLastChannel, writeLastChannel } from "@/lib/chat/last-channel";
import type { ChatView } from "@/lib/chat/chat-links";
import { useToast } from "@/lib/hooks/use-toast";
import { useIsCouncil } from "@/lib/hooks/use-tenant-kind";
import { useChapterModuleGateState } from "@/lib/hooks/use-chapter-module-gate";
import { useChapterVocabulary } from "@/lib/hooks/use-chapter-vocabulary";
import { vocab } from "@repo/org-archetypes";
import * as Sentry from "@sentry/nextjs";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useDeleteChannelFlow } from "./use-delete-channel-flow";
import { CreateChannelSheet } from "@/components/chat-admin/create-channel-sheet";
import type { ThreadRowWrites } from "./thread-panel";
import {
  classifyMessage,
  hiddenQuoteText,
  visibleTypingUsers,
  withForwardedMasked,
} from "@repo/chat-core/blocks";
import type { ResolveMember } from "@repo/chat-core/dispatch";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useChannelAsk,
  useChannelAskAccess,
  useChannelAskTurns,
} from "@/components/ask/ask-in-channel";
import { FOCUS_RING, SKIP_LINK_CLASSES } from "@/components/ui/focus";
import {
  ChannelFilters,
  ChannelList,
  REORDER_SAVE_FAILED_BODY,
  REORDER_SAVE_FAILED_TITLE,
  type ChannelReorderControls,
  type ChannelSidebarControls,
  type ChannelCategory,
  type ChatChannel,
  type ConversationRowMeta,
} from "./channel-list";
import { ChannelListSkeleton } from "./channel-list-skeleton";
import { ChatBackground, useChapterLetters } from "./chat-background";
import { ChatDropTarget } from "./chat-drop-target";
import { CatchUpOffer, useCatchUp, type CatchUpScope } from "./catch-up-panel";
import {
  MessageTimeline,
  MessageTimelineSkeleton,
  type MessageTimelineHandle,
} from "./message-timeline";
import {
  ComposerShell,
  notifyDispatchOutcome,
  type CommandFormOutcome,
} from "./composer-shell";
import { ScheduledMessagesBar } from "./schedule-send";
import {
  canBlockSender,
  channelAllowsReplies,
  channelAllowsThreadReplies,
  channelAllowsThreads,
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_LABEL,
  DELETE_MESSAGE_CONFIRM_TITLE,
  replyTargetId,
  departedIn,
  noDepartedMembers,
  rosterMembership,
  withDeparted,
  type DepartedMembers,
} from "@repo/chat-core/message-actions";
import { blockActionLabel } from "@repo/chat-core/block-copy";
import {
  CLOSE_POLL_CONFIRM_BODY,
  CLOSE_POLL_CONFIRM_LABEL,
  CLOSE_POLL_CONFIRM_TITLE,
} from "@repo/chat-core/polls";
import {
  CLOSE_SIGNUP_CONFIRM_BODY,
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_CONFIRM_TITLE,
} from "@repo/chat-core/signups";
import {
  CLOSE_FORM_CONFIRM_BODY,
  CLOSE_FORM_CONFIRM_LABEL,
  CLOSE_FORM_CONFIRM_TITLE,
} from "@repo/chat-core/forms";
import {
  CLOSE_FIND_TIME_CONFIRM_BODY,
  CLOSE_FIND_TIME_CONFIRM_LABEL,
  CLOSE_FIND_TIME_CONFIRM_TITLE,
  findTimeEventDraft,
  readFindTimePayload,
} from "@repo/chat-core/find-times";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { replyPreviewText } from "./reply-quote";
import { OpsSetupNudge } from "./ops-setup-nudge";
import { WelcomeCard } from "@/components/onboarding/welcome-card";
import { SetupChecklistSection } from "./setup-checklist";
import { NowCard } from "@/components/events/now-card";
import { ChannelMenu } from "./channel-menu";
import { pinnedMessages } from "./pins-popover";
import { useIsNarrow } from "@/lib/use-is-narrow";
import { AllThreadsPopover } from "./all-threads-popover";
import {
  anchorFor,
  MemberPopout,
  type MemberPopoutAnchor,
} from "./member-popout";
import type { ChannelRowActions } from "./channel-row-menu";
import type { ChatSearchHit } from "./chat-search-popover";
import type { BookmarkEntry } from "./bookmarks-popover";
import { BlockListNotice } from "./block-list-notice";
import { ImportantStrip } from "./important-strip";
import { useUnblockFlow } from "./use-unblock-flow";
import { useBlockFlow } from "./use-block-flow";
import {
  ReportMessageDialog,
  type ReportTarget,
} from "./report-message-dialog";
import { ForwardMessageDialog } from "./forward-message-dialog";
import {
  TimeoutMemberDialog,
  type TimeoutTarget,
} from "@/components/members/timeout-member-dialog";
import {
  MuteMemberDialog,
  type MuteTarget,
} from "@/components/members/mute-member-dialog";
import {
  CHAT_MUTE_COPY,
  chatMuteNotice,
  muteOfferedIn,
} from "@repo/chat-core/chat-mute";
import {
  chatTimeoutNotice,
  timeOutOfferedIn,
} from "@repo/chat-core/chat-timeout";
import { forwardTargetOf, type ForwardTarget } from "@repo/chat-core/forward";
import {
  JUMP_HELD_COPY,
  JUMP_MAX_OLDER_PAGES,
  JUMP_SEEKING_COPY,
  UNREACHABLE_COPY,
  type UnreachableReason,
} from "@repo/chat-core/jump";
import { compactControlClassName } from "@/components/shared/table-controls";
import { useIsDesktopShell } from "@/components/layout/shell-layout";
import {
  eventFormPrefill,
  parseEventArgs,
  parsePollArgs,
  parseTaskArgs,
  taskFormPrefill,
  type SlashCommand,
} from "@repo/chat-core/integrations";
import {
  TASK_LINK_UNCONFIRMED_WARNING,
  type DispatchResult,
} from "@repo/chat-core/dispatch";
import { taskDraftFrom, type TaskDraft } from "@/components/tasks/task-draft";
import type { HoursDraft } from "@/components/service/log-hours-form";
import type { PointsDraft } from "@/components/points/points-adjustment-form";
import { useSubscriptionGate } from "@/components/shared/subscription-gate";
import {
  emptyPollDraft,
  pollDraftFromArgs,
  type PollDraft,
} from "@repo/chat-core/poll-draft";
import {
  eventQuickDraftFrom,
  type EventQuickDraft,
} from "@repo/chat-core/event-quick-draft";
import { emptyFindTimeDraft, type FindTimeFormDraft } from "@repo/chat-core/find-time-draft";
import {
  FindTimeScheduleContext,
  type ScheduleFindTime,
} from "./find-time-schedule";
import { isoToLocalInput } from "@/components/events/local-input";
import {
  Composer,
  EventEditorDialog,
  EventQuickForm,
  FindTimeForm,
  LogHoursForm,
  MemberDetailSheet,
  PointsAdjustmentForm,
  PollForm,
  preloadChatPanels,
  preloadComposer,
  TaskForm,
  ThreadPanel,
} from "./deferred-panels";
import { TaskPlusView } from "./task-link-picker";
import { afterFirstPaint } from "@/lib/after-first-paint";
import { usePlusDrafts } from "./use-plus-drafts";
import {
  PLUS_MENU_COMMANDS,
  PLUS_MENU_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
  plusMenuForms,
  type PlusMenuCommand,
  type PlusMenuForm,
} from "@repo/chat-core/plus-menu";
import type { ChatNotificationLevel } from "@repo/hooks";
import { InlineNote, InlineNoteAction } from "@/components/shared/inline-note";

/** What a + menu form says when its write threw after the request went out. */
const FORM_UNCONFIRMED_WARNING = {
  event: CREATE_CARD_WORDS.eventUnconfirmed,
  task: CREATE_CARD_WORDS.taskUnconfirmed,
  hours:
    "Couldn't confirm the hours were logged. Check the Service page before you log them again.",
  points:
    "Couldn't confirm the points were adjusted. Check the points ledger before you adjust them again.",
  link: TASK_LINK_UNCONFIRMED_WARNING,
} as const;

/**
 * What a + card form's notice is about (#3913): the form's thing, not a
 * command the member never typed ("Task not confirmed", not "/task not
 * confirmed").
 */
const FORM_SUBJECT = {
  event: "Event",
  task: "Task",
  hours: "Service hours",
  points: "Points",
  link: "Task link",
} as const;

interface DirectoryMember {
  user_id: string;
  display_name: string;
}

/**
 * Resolve a `/points @member` token to a single chapter member. Tiered and
 * fail-closed: exact user id → exact display name → name without spaces →
 * first name → unique prefix. Ambiguity at any tier (or no match) returns
 * `null` so the dispatcher never adjusts the wrong person.
 */
function matchMember(
  list: DirectoryMember[],
  token: string,
): DirectoryMember | null {
  const needle = token.trim().toLowerCase();
  if (needle.length === 0) return null;
  const lower = (s: string) => s.toLowerCase();
  const noSpace = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const firstWord = (s: string) => s.toLowerCase().split(/\s+/)[0] ?? "";

  const tiers: Array<(m: DirectoryMember) => boolean> = [
    (m) => m.user_id.toLowerCase() === needle,
    (m) => lower(m.display_name) === needle,
    (m) => noSpace(m.display_name) === needle,
    (m) => firstWord(m.display_name) === needle,
    (m) => lower(m.display_name).startsWith(needle),
  ];
  for (const pred of tiers) {
    const hits = list.filter(pred);
    if (hits.length === 1) {
      return { user_id: hits[0]!.user_id, display_name: hits[0]!.display_name };
    }
    if (hits.length > 1) return null;
  }
  return null;
}

/**
 * Below this content width (the header inside its padding) the channel header
 * has no room for the name, its description and four buttons, so Threads moves
 * into the channel menu; it comes back out at 680 (`useIsNarrow`'s slack).
 * Chat beside a page (#5575), a thread beside the channel on a laptop, and a
 * narrow window all land here.
 */
const NARROW_CHANNEL_HEADER_BELOW = 640;

/**
 * Marks the history entry a channel pick pushes below `lg`, so Back returns
 * from the thread to the channel list (#3824).
 *
 * The value is this document's own token, not `true`. History state outlives
 * a reload, but the entry under a marked one then belongs to the document the
 * reload discarded, and going back to it is a full page load, not a
 * `popstate`. A marker from another document is not ours to go back through.
 */
const THREAD_PANE_HISTORY_KEY = "frappChatThreadPane";

/**
 * How soon after a `popstate` the address it moved to counts as history
 * being walked rather than a link arriving (#6041). The router hands the new
 * address over within a frame or two.
 */
const WALKED_HISTORY_MS = 1000;

/**
 * How long a move between `/chat` and `/messages` the address sync asked the
 * router for holds the sync off. A navigation the router drops (another
 * one overtook it) must not leave the sync off for the rest of the visit.
 */
const KIND_NAVIGATION_MS = 3000;
const THREAD_PANE_DOCUMENT_TOKEN = `${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2)}`;

function isThreadPaneEntry(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Record<string, unknown>)[THREAD_PANE_HISTORY_KEY] ===
      THREAD_PANE_DOCUMENT_TOKEN
  );
}

/**
 * Marks the entry a pick's entry was pushed over (#3836). A Back from `lg` up
 * that lands on it has just left the pick's entry, which changes nothing on
 * screen there, so it carries on one more entry.
 */
const UNDER_THREAD_PANE_HISTORY_KEY = "frappChatUnderThreadPane";

function isUnderThreadPaneEntry(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Record<string, unknown>)[UNDER_THREAD_PANE_HISTORY_KEY] ===
      THREAD_PANE_DOCUMENT_TOKEN
  );
}

/** Takes the under-a-pick marker off the current entry, keeping the rest. */
function unmarkUnderThreadPaneEntry(): void {
  const rest = { ...(window.history.state as Record<string, unknown>) };
  delete rest[UNDER_THREAD_PANE_HISTORY_KEY];
  window.history.replaceState(rest, "");
}

/**
 * Marks an entry whose conversation a message thread was opened over (#6041),
 * so a Back from the thread's entry below `lg` lands on the conversation, not
 * the list. Unlike `THREAD_PANE_HISTORY_KEY`, the arrow doesn't go back
 * through it: it was not a pick from the list.
 */
const CONVERSATION_HISTORY_KEY = "frappChatConversation";

function isConversationEntry(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Record<string, unknown>)[CONVERSATION_HISTORY_KEY] ===
      THREAD_PANE_DOCUMENT_TOKEN
  );
}

/** Marks the current entry with `CONVERSATION_HISTORY_KEY`, keeping the rest. */
function markConversationEntry(): void {
  const current = window.history.state as Record<string, unknown> | null;
  window.history.replaceState(
    { ...current, [CONVERSATION_HISTORY_KEY]: THREAD_PANE_DOCUMENT_TOKEN },
    "",
  );
}

/** Pushes this document's marked, same-URL entry for an opened thread. */
function pushThreadPaneEntry(): void {
  // The spreads keep Next's own `__NA` state, so its patched `replaceState`
  // and `pushState` pass the entries straight through.
  const current = window.history.state as Record<string, unknown> | null;
  window.history.replaceState(
    { ...current, [UNDER_THREAD_PANE_HISTORY_KEY]: THREAD_PANE_DOCUMENT_TOKEN },
    "",
  );
  const rest: Record<string, unknown> = { ...current };
  delete rest[UNDER_THREAD_PANE_HISTORY_KEY];
  window.history.pushState(
    { ...rest, [THREAD_PANE_HISTORY_KEY]: THREAD_PANE_DOCUMENT_TOKEN },
    "",
  );
}

/**
 * Overlays that own `Esc` while open. Radix closes them on the same keydown,
 * before this listener runs but while they are still in the DOM.
 */
const ESCAPE_OWNERS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';

/**
 * Whether an `Esc` is someone else's: typed in a field or the composer (which
 * cancel a reply or an edit with it), or closing an open overlay. Chat only
 * takes the key when nothing else would have (#3824).
 */
function escapeBelongsElsewhere(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return true;
    if (target.closest("input, textarea, select")) return true;
  }
  return document.querySelector(ESCAPE_OWNERS) !== null;
}

/**
 * What the chat's full event editor opens on (#3773, #6335): the `datetime-
 * local` prefill, the channel its card posts in, and, when a Find a time
 * card's Schedule opened it, which card and time to link the new event to.
 */
interface EventEditorOpening {
  open: boolean;
  channelId: string;
  name?: string;
  description?: string;
  location?: string;
  pointValue?: number;
  startAt?: string;
  endAt?: string;
  findTime?: {
    messageId: string;
    optionId: string;
    threadRootId: string | null;
  };
}

/** The editor's opening from the + card's Event form's More options. */
function eventEditorFromQuickDraft(
  channelId: string,
  draft: EventQuickDraft,
): EventEditorOpening {
  return {
    open: true,
    channelId,
    name: draft.name,
    location: draft.location,
    pointValue: draft.pointValue,
    startAt: prefillLocalInput(draft.date, draft.startTime),
    endAt: prefillLocalInput(draft.date, draft.endTime),
  };
}

/**
 * A typed `/event` date and clock time as a `datetime-local` value, or
 * `undefined` unless both are there (the form's field takes neither alone).
 */
export function prefillLocalInput(
  date: string | undefined,
  time: string | undefined,
): string | undefined {
  if (!date || !time) return undefined;
  const [hours = "", minutes = ""] = time.split(":");
  return `${date}T${hours.padStart(2, "0")}:${minutes}`;
}

/**
 * The chat surface: channels column, then thread and composer.
 *
 * **Two columns, flush, full height** (`1b`). It was three, the third being a
 * Details rail that hosted the old `ThreadPanel` over a static placeholder.
 * #2142 deleted both: the quote above a reply now scrolls this timeline to the
 * message it quotes (`MessageItem`'s `onJumpToParent`). Message threads
 * (#3785) are a different feature: their `ThreadPanel` (`./thread-panel`)
 * opens over this column, in place of the timeline, never as a third column.
 * Both are recorded in `spec/ui/web-dashboard/README.md` § Chat.
 *
 * **The panes are not cards, and that is load-bearing.** They used to be
 * `<Card>`s, so the whole surface painted `--card` — and `components.md` §11
 * then specced the incoming bubble as `--card` with a hairline, so a card on a
 * card was `#1E1B17` on `#1E1B17` and the bubble simply did not exist. The
 * reference resolves it the other way round (`canvas-screens.dc.html` s05):
 * the thread sits on `--background`, the app floor. The bubble is gone since
 * #2873, but the cards posted into the thread are still the step above it, and
 * a hovered row lifts to `--surface-1`. The channels column is `--surface-1`, the ladder step foundations
 * §2 assigns to nav chrome, which is what the sidebar already uses.
 *
 * Every async branch renders an explicit state, and none of them replaces the
 * route: they render inside the thread column with the frame already up, which
 * is what the board's first-paint contract asks for. The no-chapter branch was
 * the last exception and is one too, as of #2145.
 */

export function ChatShell({
  initialChannelId = null,
  initialMessageId = null,
  initialThreadId = null,
  addressed = false,
  defaultMembersHidden = false,
  toolBeside = false,
  onClose,
  view = "channels",
  onPick,
  shown = true,
  newMessageAsked = false,
}: {
  initialChannelId?: string | null;
  initialMessageId?: string | null;
  /** The address's open thread (`&thread=<root message id>`, #6041). */
  initialThreadId?: string | null;
  /**
   * The panel is the page (`/chat`, `/messages`), so the address follows the
   * open conversation and thread (#6041, `spec/ui/web-dashboard/README.md`
   * § Addresses). Beside any other page the conversation is remembered, not
   * addressed, so Back keeps moving through that page (#5575).
   */
  addressed?: boolean;
  /**
   * The member list column's remembered state, read from its cookie on the
   * server (`lib/chat/members-panel.ts`) so the column paints right first time.
   */
  defaultMembersHidden?: boolean;
  /**
   * Chat is open beside a tool page (`dashboard-shell.tsx`, #3779). The
   * member column closes on its own then, and the people button opens the
   * list as a Panel; the remembered preference is untouched, so the column
   * comes back with chat alone.
   */
  toolBeside?: boolean;
  /**
   * Closes the chat panel and leaves the tool page beside it (#4223). The
   * shell passes it only while chat sits beside a page from the side-by-side
   * width up: alone, or below that width, there is nothing to close chat
   * into, so the header draws no X.
   */
  onClose?: () => void;
  /**
   * Which page the panel is (#3774, #5946). `direct` is the Messages page:
   * the member's direct and group messages listed beside the open one.
   * `channels` is everywhere else, where the panel is the open conversation
   * alone and the chapter's channels are in the sidebar. Each lands on its
   * own last conversation.
   */
  view?: ChatView;
  /**
   * The member picked a row from a list: a channel in the sidebar, or a
   * conversation on the Messages page. The panel has selected it; the shell
   * makes sure it is on screen (it may be closed beside a page, or hidden
   * behind Chapter settings).
   */
  onPick?: (kind: ChatView, channelId: string) => void;
  /**
   * Whether the conversation is on screen. The shell keeps the panel mounted
   * where it has no room to show (closed beside a page, behind Chapter
   * settings), because the sidebar's channel list is this panel's list; a
   * conversation nobody can see must not be stamped read.
   */
  shown?: boolean;
  /**
   * The address carries New's "New message" (`new-intent.ts`): open the
   * Messages page's people search. A prop because this panel stays mounted
   * across routes, so it can't read the address once at mount as a page does.
   */
  newMessageAsked?: boolean;
} = {}) {
  const activeChapterId = useChapterStore((state) => state.activeChapterId);
  /*
    The viewer's `users.id` for painting — live once `GET /v1/users/me` answers,
    and the one cached beside the first chunk until then (#2249).

    Every use of it on this surface is a paint: whose a row is (`viewerId`
    into the timeline, which says "You" in the accent), what a DM is called
    (`directChannelDisplayName`), whether the reply quote says "You", whether the
    live region says "You", and whether the `?message=` jump may run yet. None of
    them is a write, which is why the cached value is allowed to serve them —
    `viewer-id.tsx` and `use-first-chunk-cache.ts` hold that line and the reason
    for it.

    Still `null` when identity is genuinely unknown, and `null` still means
    withhold: the gate #2255 put in `message-timeline.tsx` is untouched, and
    every guard below reads the same way it did.
  */
  const userId = useChatViewerId();
  /*
    The *live* id, kept separately for two guards below that are not asking who
    the viewer is.

    Both are spelled `if (!liveUserId) return` and both were written when the
    two questions had the same answer. They are really asking **"has the
    authoritative window loaded yet?"**, and `GET /v1/users/me` having answered
    was the proxy they had for it. #2249 breaks that proxy on purpose: identity
    can now resolve from disk while the network has returned nothing, which is
    the whole point for painting and exactly wrong for these two.

    So they keep the proxy they have always used rather than being quietly
    re-timed by a change about something else. It is still a proxy — the
    identity query and the messages query are independent, so it was never
    airtight — and #2269 tracks replacing it with a signal that actually says
    whether the live window has landed.
  */
  const { userId: liveUserId } = useFrappUser();
  // From the member view, like the slash gate below: `useOrgConfig()` needs
  // `chapter-config:view`, which no seeded role below the Exec board holds (#2957),
  // so members got `/rush` in place of their chapter's recruitment word.
  // `undefined` until the read answers, which the palette shows as `/rush`.
  const chapterVocabulary = useChapterVocabulary();
  const recruitmentVocab = chapterVocabulary
    ? vocab("recruitment", chapterVocabulary)
    : undefined;

  const channelsQuery = useChannels();
  // Whether there is a chapter to read at all. With no membership the channel
  // reads never go out (#4094), so their queries stay pending and the pane
  // has to learn "no chapter" from here rather than from a settled list.
  const chapterScope = useChapterScope();
  const categoriesQuery = useCategories();
  // Names for message authors and DM titles. Shares its query key with the
  // roster read below, so react-query serves both from one fetch.
  const {
    byId: memberNames,
    nameFor,
    typistLabelFor,
    avatarFor,
    roleColorFor,
    avatarTintFor,
    isPending: rosterPending,
    rosterLoading,
    isError: rosterError,
  } = useMemberDisplayNames();
  // Per-channel notification levels, from their own endpoint rather than the
  // channel payload — the same split unread counts use, and for the same
  // recorded reason (see `channel-list.tsx`, which explains how a `muted` field
  // nothing populated stayed permanently falsy).
  const notificationPrefsQuery = useChannelNotificationPreferences();
  const levelByChannelId = useMemo(() => {
    const map = new Map<string, ChatNotificationLevel>();
    // Keyed off `data`, NOT `isError`. TanStack Query keeps the last good
    // `data` when a *background refetch* fails, so bailing on `isError` threw
    // away still-valid levels the user had already seen: one 502 during an API
    // restart and every muted channel silently rendered as unmuted, which is
    // precisely the "claims a channel is not muted when it is" failure this
    // guard was meant to avoid. With no data at all the map stays empty and
    // callers fall back, which is the honest un-configured state.
    if (!notificationPrefsQuery.data) {
      return map;
    }
    for (const row of notificationPrefsQuery.data) {
      map.set(row.channel_id, row.level);
    }
    return map;
  }, [notificationPrefsQuery.data]);
  // Where each channel's level came from, so its notification menus select
  // "Follow my setting" unless the member set the channel (2026-12-02).
  const levelSourceByChannelId = useMemo(
    () =>
      new Map(
        (notificationPrefsQuery.data ?? []).map((row) => [
          row.channel_id,
          channelLevelSource(row),
        ]),
      ),
    [notificationPrefsQuery.data],
  );
  // The rail's Hide muted filter reads this: `undefined` while the levels are
  // unknown, so the filter hides nothing on missing data (#2877). The rule is
  // shared with mobile's s04.
  const mutedChannelIds = useMemo(
    () =>
      sidebarMutedChannelIds({
        data: notificationPrefsQuery.data,
        isError: notificationPrefsQuery.isError,
      }),
    [notificationPrefsQuery.data, notificationPrefsQuery.isError],
  );
  // Unread styling reads the levels the other way round (#6471, one rule
  // with the phone): the last good levels, and while none were ever known a
  // channel's plain unread is quiet. The rows, Unread only, folds and the
  // New unreads pill read it, so they agree.
  const quietsUnread = useMemo(() => {
    const stylingMuted = unreadStylingMutedIds(notificationPrefsQuery.data);
    return (channelId: string) => quietsPlainUnread(stylingMuted, channelId);
  }, [notificationPrefsQuery.data]);

  const channels = useMemo(
    () =>
      asArray<ChatChannel>(channelsQuery.data).map((ch) => ({
        ...ch,
        // `muted` finally has a writer. It has been on this type since the
        // channel list was built and was populated nowhere until now, so the
        // "muted" indicator it gates could never render.
        muted: levelByChannelId.get(ch.id) === "off",
      })),
    [channelsQuery.data, levelByChannelId],
  );
  // The channel a new member lands in, where the welcome card shows (#5627).
  const defaultChannelId = useMemo(
    () =>
      landingChannelId(
        channels.filter((ch) => !isDirectChannel(ch)),
        null,
      ),
    [channels],
  );
  const directView = view === "direct";
  // The two lists (#3774): the chapter's channels, which the sidebar holds,
  // and the member's direct and group messages, which the Messages page
  // lists. Everything that resolves a channel by id (links, search,
  // bookmarks, mentions) still reads the whole list.
  const plainChannels = useMemo(
    () => channels.filter((ch) => !isDirectChannel(ch)),
    [channels],
  );
  const directChannels = useMemo(
    () => channels.filter((ch) => isDirectChannel(ch)),
    [channels],
  );
  // The page's own list: where a visit with nothing picked lands.
  const railChannels = directView ? directChannels : plainChannels;

  // Always formal (#3787): every row asks its channel's density by id, so the
  // locked ids are copied where those rows read them. Only from a loaded list:
  // a list still loading must not clear the locks a cached one set.
  useEffect(() => {
    if (channelsQuery.data) {
      syncLockedChannels(asArray<ChatChannel>(channelsQuery.data));
    }
  }, [channelsQuery.data]);
  const setDisplayLock = useSetChannelDisplayLock();

  // The rail groups plain channels under these. Passed through in the order the
  // API returned them — `SupabaseChatCategoryRepository.findByChapter` orders by
  // `display_order` and then `created_at` server-side, so there is nothing to
  // re-sort here.
  //
  // **A failed categories fetch degrades to the flat list rather than an error
  // state.** Unlike `channelsQuery` below, there is no `isError` branch:
  // `asArray` turns the absent payload into `[]` and every channel falls into
  // the default "Channels" group, which is exactly the pre-category rail.
  //
  // **Nothing waits for it either.** Chat used to gate the whole shell on
  // `categoriesQuery.isPending`, which bought a rail that painted grouped on
  // first render rather than flat-then-reflowed, and made every cold load wait
  // out the fetch, a failing one through the query provider's retry backoff
  // (`spec/ui/resilience/api-retry.md` § Reads). The framework board's
  // first-paint contract (`1s`) prices that the other way round: it lists the
  // gate under "delete" and accepts the reflow in as many words, "Categories
  // regroup only below the fold or on next visit". So a pending fetch renders
  // `[]`, which is the same flat rail the failed fetch degrades to.
  const categories = useMemo(
    () => asArray<ChannelCategory>(categoriesQuery.data),
    [categoriesQuery.data],
  );

  // The pane-history refs (#3824), described with `openThreadPane` below.
  // Declared here because the URL-target effect clears `onThreadEntry`.
  const onThreadEntry = useRef(false);
  const backPending = useRef(false);
  const openAfterBack = useRef(false);
  // Set by `openThreadPane` for the address sync, cleared every commit.
  const paneEntryToAddress = useRef(false);
  // When the last `popstate` landed: the address that follows it is history
  // being walked, which sets the pane itself, not a link arriving.
  const poppedAt = useRef(Number.NEGATIVE_INFINITY);

  // Seeded from the `?channel=` query param a caller (e.g. the member
  // directory's Message action, a chat notification, a command-palette
  // search hit) may navigate here with — see `activeChannelId` below for what
  // happens before that channel has loaded into `channels`.
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    initialChannelId,
  );
  // A caller-supplied channel id can be stale (deleted channel) or
  // inaccessible (membership changed since the link was made). Falling back
  // to #general for either case *silently* would make a broken deep link
  // indistinguishable from an intentional one — so this is tracked
  // separately from "no target was requested at all", and surfaces its own
  // empty state below rather than folding into the general fallback.
  const [channelTargetDismissed, setChannelTargetDismissed] = useState(false);
  // The address's `message=` when it is on the channel's timeline. With a
  // `thread=` beside it the message is a reply in that thread (#4975), which
  // the timeline doesn't hold: the open thread scrolls to it (`threadJump`
  // below) and the timeline is left alone.
  const timelineMessageId = initialThreadId ? null : initialMessageId;
  // State, not a ref: the jump effect below needs to re-run when *only* this
  // changes (a second message-only link into an already-active, already-
  // loaded channel touches nothing else the effect depends on).
  const [pendingMessageId, setPendingMessageId] = useState(timelineMessageId);
  // Which channel the pending jump's message actually lives in.
  //
  // Was read straight off `initialChannelId` (the URL param), which conflated
  // "the channel this deep link named" with "the channel this jump targets".
  // Those were the same thing only while deep links and the in-channel pins
  // panel were the only jumps. Both the chapter-wide Bookmarks panel (#462) and
  // chat search (#469) routinely target a *different* channel than the URL
  // named, and against the old guard such a jump was silently dropped, because
  // `activeChannelId` never equals a stale `initialChannelId` again. `null`
  // means "no channel was named; jump in whatever channel ends up active",
  // which is the message-only link case.
  const [pendingJumpChannelId, setPendingJumpChannelId] = useState<
    string | null
  >(initialChannelId);
  // Set when a jump target resolved to a channel but was not in its loaded
  // window. This is the difference between a control that quietly does nothing
  // and one that says why it could not — the whole reason `scrollToMessage`
  // now reports reachability.
  //
  // Scoped to the channel it was raised in, not a bare message id. An
  // unscoped notice followed the member around: switching channels from the
  // rail left it standing in a channel the message was never in, and a
  // `?message=` link with no channel (so no `pendingJumpChannelId` to gate on)
  // re-raised it in every channel visited until it was dismissed.
  //
  // `reason` is why, since older history can now be loaded (#1571): the
  // target is past what a jump pages back (`far`), the channel's history ran
  // out without it (`missing`), a read it needed failed (`error`), or the
  // channel's messages failed to load and the timeline shows that (`unloaded`).
  const [unreachableTarget, setUnreachableTarget] = useState<{
    messageId: string;
    channelId: string | null;
    reason: UnreachableReason;
  } | null>(null);
  // The jump currently paging older history to reach its target, for the
  // "Finding that message..." line. Keyed like the notice, by message.
  const [seekingMessageId, setSeekingMessageId] = useState<string | null>(null);
  // Older pages this jump has asked for, bounded by `JUMP_MAX_OLDER_PAGES`.
  // Keyed on the attempt and the message, so a new request starts from zero.
  // `caughtUp` records the one forward read (`loadNewer`) each request makes
  // before paging back; `seekTick` re-runs the jump when that read lands.
  const jumpSeek = useRef<{
    attempt: number;
    messageId: string;
    channelId: string | null;
    pages: number;
    caughtUp: boolean;
    forwardFailed: boolean;
  }>({
    attempt: -1,
    messageId: "",
    channelId: null,
    pages: 0,
    caughtUp: false,
    forwardFailed: false,
  });
  const [seekTick, setSeekTick] = useState(0);
  // Bumped on every jump request so re-picking the SAME target re-runs the
  // effect. Without it, asking again for something already resolved as
  // unreachable changed no dependency, so the effect never re-ran: the notice
  // cleared and nothing else happened — an inert row again, on the natural
  // "did that work?" second click.
  const [jumpAttempt, setJumpAttempt] = useState(0);
  // `initialChannelId`/`initialMessageId` are only read by `useState`'s
  // initializer on first mount. A second deep link (another notification, a
  // second command-palette hit), or Back and Forward through the address
  // (#6041), only changes these *props* — Next's App Router updates search
  // params without remounting the page — so without this, the new target is
  // silently dropped. `adoptTarget` below re-applies it whenever it's
  // genuinely new and not already on screen, which is what makes each deep
  // link a fresh navigation intent and each Back a step.
  const [seenTarget, setSeenTarget] = useState({
    channelId: initialChannelId,
    messageId: timelineMessageId,
    addressed,
  });
  // Counted whenever the address brought a target the panel wasn't showing;
  // `channel` says whether it named a conversation.
  const [adoption, setAdoption] = useState({ count: 0, channel: false });
  // The channel a link or the address asked for, held after an unreachable
  // one is taken off the address (#6041), so its note stays.
  const [requestedChannelId, setRequestedChannelId] =
    useState(initialChannelId);
  // An unreachable channel this panel took off the address itself: the
  // address then naming none is not a new target.
  const [droppedChannelId, setDroppedChannelId] = useState<string | null>(null);
  /**
   * Which of the two columns is on screen below `lg`.
   *
   * The shell's responsive contract is two states switching once at `lg`
   * (`spec/ui/web-dashboard/README.md` § Responsive contract), and chat has to
   * hold it: below `lg` the app
   * nav is a drawer and the chat panel is the whole viewport, so a 240px channels
   * column beside the thread leaves the thread about 135px wide at the
   * documented 375px floor. That is not a narrow layout, it is an unusable one,
   * and it clears the floor's horizontal-scroll check while failing what the
   * check is for.
   *
   * So below `lg` exactly one column renders, the way every chat client on a
   * phone does it. At `lg` and up this is inert: the chapter's channels are
   * in the sidebar (#5946), the Messages page shows its list beside the
   * conversation, and beside a tool page the panel is the conversation alone.
   *
   * Defaults to the thread rather than the list: a channel is always resolved
   * (the rail falls back to #general), and a `?message=` deep link must land on
   * the message rather than on a list the member then has to navigate out of.
   */
  const [narrowPane, setNarrowPane] = useState<"channels" | "thread">("thread");
  // Direct messages' people search (#4668), opened by its field, the New
  // message pencil and the empty list's prompt.
  const [dmSearchOpen, setDmSearchOpen] = useState(false);
  /*
    The member list (#3536). From 1280px it is a column beside the timeline,
    shown unless the member hid it, which a cookie remembers. Below that there
    is no room for a third column, so the same toggle opens it as a list
    under the button (#4593), as Slack's and Discord's members button does
    once their column won't fit.
  */
  const [membersHidden, setMembersHidden] = useState(defaultMembersHidden);
  const [membersSheetOpen, setMembersSheetOpen] = useState(false);
  const membersButtonRef = useRef<HTMLButtonElement>(null);
  /*
    The channel header measures itself, because chat's width says little
    about the window's: beside a page, or squeezed by a thread beside it, the
    header is phone-narrow on a wide screen. Narrow, the Threads button moves
    into the channel menu so the channel's name keeps the row (Paul,
    2026-11-24: the name read "A..." beside four buttons). `null` before the
    first measure draws the wide header, as the server does.
  */
  const [channelHeaderRef, narrowHeader] = useIsNarrow<HTMLElement>(
    NARROW_CHANNEL_HEADER_BELOW,
  );
  const wideWindow = useMediaQuery(WIDE_CHAT_QUERY);
  // Room for the column: a wide window, and no tool page beside chat.
  const isWideChat = wideWindow && !toolBeside;
  const toggleMembers = () => {
    if (!isWideChat) {
      setMembersSheetOpen(true);
      return;
    }
    const next = !membersHidden;
    setMembersHidden(next);
    persistMembersHidden(next);
  };
  // From `lg` up the conversation is always on screen with whatever list it
  // has: the sidebar's channels, or the Messages page's own pane.
  const isDesktopShell = useIsDesktopShell();
  const twoColumns = isDesktopShell;
  // The classes that show one pane at a time, below `lg`.
  const oneOnly = "max-lg:hidden";
  const oneAtATimeOnly = "lg:hidden";
  // The sidebar's place for the chapter's channels (`channel-list-slot.tsx`).
  const { slot: sidebarSlot, notifyPicked } = useChannelListSlot();

  // A target the address brought (`adoptTarget` below): the entry is one
  // Next or the browser moved to, not the one this mount marked (#3824), so
  // the arrow must not go back through it and the next pick pushes its own.
  // Below `lg` a link brings its conversation on screen, which is the whole
  // point of following one. Not a walk through history, whose `popstate` has
  // already set the pane, and not an address that names no conversation:
  // yanking someone off the list they are reading is not what "no target"
  // should mean.
  useEffect(() => {
    if (adoption.count === 0) return;
    onThreadEntry.current = false;
    if (!adoption.channel) return;
    if (performance.now() - poppedAt.current < WALKED_HISTORY_MS) return;
    setNarrowPane("thread");
  }, [adoption]);

  /*
    Getting back from a channel without hunting for the arrow (#3824): the
    browser's Back and `Esc` return to the channel list.

    Below `lg` the thread and the list are one screen each, so opening a
    channel from the list is a step the member expects Back to undo. Picking a
    row pushes a same-URL history entry marked `THREAD_PANE_HISTORY_KEY`, and a
    `popstate` that lands off a marked entry shows the list. The arrow and
    `Esc` show the list at once and go back through that entry when we are on
    it, so the list is never one Back press away while also being on screen. A
    thread that opened without a pick (the landing channel, a deep link) has
    no entry of its own, and going back from it just shows the list, as the
    arrow always did.

    "On it" is the marker or `onThreadEntry`. The ref covers a later soft
    navigation to the same URL (the nav's Chat link, a notification for
    `/chat`): Next then rewrites the entry's state without our marker
    (`preserveCustomHistoryState: false`), and only this mount still knows the
    entry is the one it pushed. A new URL target (a Find result, a
    notification) is an entry Next pushed, so it clears the ref.
    `backPending` keeps a quick second press from going back a second entry,
    out of `/chat`, before the first `popstate` lands, and a pick made in that
    window pushes its entry once the `popstate` has.

    The spread keeps Next's own `__NA` state on the entry, which its patched
    `pushState` then passes straight through, and its `popstate` handler
    restores the same route for the same URL.

    From `lg` up a pick pushes nothing. The list is on screen beside the
    thread there, except beside a tool, where the panel is one pane wide
    (#5575): the arrow and `Esc` switch its pane without touching history, and
    no `popstate` moves it, so Back keeps moving between pages. An entry pushed below `lg` can outlive a
    widening past it (a tablet turned to landscape, a resized window), and
    there the Back that pops it would change nothing on screen (#3836). So the
    pick also marks the entry it pushed over, and a `popstate` landing on that
    entry from `lg` up unmarks it and goes back once more, past the same-URL
    pair. Any landing on it unmarks it, so a later page pushed from it is never
    skipped, and narrowing before the Back keeps the pick's Back step.
  */
  const openThreadPane = useCallback(() => {
    setNarrowPane("thread");
    if (isDesktopShell) return;
    // A pick while our own Back is still traversing: `history.state` is the
    // entry being left, so push only once the `popstate` lands.
    if (backPending.current) {
      openAfterBack.current = true;
      return;
    }
    if (onThreadEntry.current) return;
    if (isThreadPaneEntry(window.history.state)) {
      onThreadEntry.current = true;
      return;
    }
    pushThreadPaneEntry();
    onThreadEntry.current = true;
    // The pick's own step: the address sync moves this entry to the picked
    // conversation rather than pushing a second one over it.
    paneEntryToAddress.current = true;
  }, [isDesktopShell]);
  // Read by `backToChannels` and the `popstate` listener, which subscribes once.
  const isDesktopShellRef = useRef(isDesktopShell);
  useEffect(() => {
    isDesktopShellRef.current = isDesktopShell;
  }, [isDesktopShell]);
  const backToChannels = useCallback(() => {
    setNarrowPane("channels");
    // From `lg` up there is no pane to go back to, and a Back would leave
    // the page, even when a below-`lg` pick's entry is still under it.
    if (isDesktopShellRef.current) return;
    if (backPending.current) return;
    if (onThreadEntry.current || isThreadPaneEntry(window.history.state)) {
      backPending.current = true;
      onThreadEntry.current = false;
      window.history.back();
    }
  }, []);
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      poppedAt.current = performance.now();
      const ownBack = backPending.current;
      if (isUnderThreadPaneEntry(event.state)) {
        unmarkUnderThreadPaneEntry();
        if (!ownBack && !openAfterBack.current && isDesktopShellRef.current) {
          // The browser's Back left a below-`lg` pick's entry from `lg` up,
          // where the list was already on screen: finish the press (#3836).
          // The pane stays as it is: beside a tool it is the member's
          // choice, not the history's (#5575).
          onThreadEntry.current = false;
          window.history.back();
          return;
        }
      }
      backPending.current = false;
      if (openAfterBack.current) {
        openAfterBack.current = false;
        pushThreadPaneEntry();
        onThreadEntry.current = true;
        setNarrowPane("thread");
        return;
      }
      const thread = isThreadPaneEntry(event.state);
      onThreadEntry.current = thread;
      const pane = thread || isConversationEntry(event.state);
      // From `lg` up the pane never follows history. With two columns it
      // changes nothing; beside a tool (#5575) chat stays mounted across tool
      // pages, and a Back between them must not swap the open conversation
      // for the list.
      if (isDesktopShellRef.current) return;
      setNarrowPane(pane ? "thread" : "channels");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // `useChannels()` can serve a read up to its `staleTime` old. A channel
  // created moments ago (a fresh DM, a newly shared private channel) can
  // legitimately be absent from that cached read — declaring it "not found"
  // on a stale list would be a false alarm, not an honest one. A forced
  // refetch per target keeps the "missing" verdict below trustworthy.
  // Only once the read can be scoped: `refetch()` ignores the hook's own
  // `enabled`, so without this a link with no chapter sent the 400 (#4094).
  const refetchChannels = channelsQuery.refetch;
  useEffect(() => {
    if (requestedChannelId === null || chapterScope !== "chapter") return;
    void refetchChannels();
  }, [requestedChannelId, refetchChannels, chapterScope]);

  // A caller can pass a channel *name* (onboarding's completion redirect
  // uses the literal `general`) as well as an id, and `activeChannelId`
  // resolves either, so "missing" means neither matches.
  const requestedChannelMissing =
    !channelTargetDismissed &&
    requestedChannelId !== null &&
    selectedChannelId === requestedChannelId &&
    channels.length > 0 &&
    !channelsQuery.isFetching &&
    !channels.some(
      (ch) => ch.id === requestedChannelId || ch.name === requestedChannelId,
    );
  /*
    The member's last channel is remembered per browser, member and chapter.
    A member whose token carries no chapter claim still has a working channel
    list (sole membership resolves server-side), so they are keyed "sole",
    as on mobile, rather than never being remembered.
  */
  const lastChannelChapter = activeChapterId ?? "sole";
  /*
    The open channel Realtime kept refusing once it was open: deleted, or the
    member's access went (#5765). Held against what was open when it happened
    (the selection, the list and the chapter), so the thread says it is gone
    instead of quietly landing on another channel when the re-read list drops
    it, and anything that opens something else moves on from it: a channel
    picked from the rail, the other list, a chapter switch, or a selection
    cleared by a delete or a hidden DM. Set below, once the channel's hook
    reports it; let go here, while rendering, once what was open changes.
  */
  const [lostChannel, setLostChannel] = useState<{
    selected: string | null;
    view: ChatView;
    chapter: string;
  } | null>(null);
  const channelLost =
    lostChannel !== null &&
    lostChannel.selected === selectedChannelId &&
    lostChannel.view === view &&
    lostChannel.chapter === lastChannelChapter;
  if (lostChannel !== null && !channelLost) setLostChannel(null);
  const activeChannelId = useMemo(() => {
    if (requestedChannelMissing || channelLost) return null;
    if (selectedChannelId) {
      const selected =
        channels.find((ch) => ch.id === selectedChannelId) ??
        channels.find((ch) => ch.name === selectedChannelId);
      if (selected) return selected.id;
    }
    if (channels.length === 0) return null;
    /*
      Landing waits for identity: the stored channel is keyed by member, and
      landing on `#general` first would stamp its read cursor (the mark-read
      effect below) over messages the member never saw, then jump a render
      later. A selection or a link above never waits.

      Read fresh, not once at mount: a fallback later in the visit (the open
      channel deleted, the open DM hidden) reads the conversation that was
      just open, which the landing skips as hidden or missing, so Chat lands
      on `#general` and Direct messages on none, rather than on one from page
      load.

      Shared with the first-chunk cache, which pins both lists' landings
      against eviction (`evictOldestTails`): the rules have to be one rule or
      the cache misses here.
    */
    if (!userId) return null;
    // Each list lands in its own half, on its own last conversation (#3774).
    // Direct messages open only the one the member had open: there is no
    // default to fall back to, and opening one they didn't pick would mark
    // its messages read, a direct message's red count gone unseen. With none,
    // the thread column asks them to pick one.
    const last = readLastChannel(userId, lastChannelChapter, view);
    return directView
      ? lastChannelLandingId(railChannels, last)
      : landingChannelId(railChannels, last);
  }, [
    selectedChannelId,
    channels,
    railChannels,
    requestedChannelMissing,
    channelLost,
    userId,
    lastChannelChapter,
    view,
    directView,
  ]);
  /*
    The address moved (#6041): a link, a notification, or Back and Forward
    through what this panel pushed. Adjusted while rendering (React's pattern
    for a reset on a prop), so the conversation the address names is the one
    on screen before any effect runs, and the address sync below never reads
    a stale pair and pushes the old conversation back. A move this panel made
    itself (a pick, a jump) names what is already on screen, so it changes
    nothing here; a `message=` taken off once its jump landed is not a new
    target either.
  */
  // Set when this render took the address's conversation, so the list switch
  // below (`seenView`) doesn't drop it: the address moving between `/chat` and
  // `/messages` changes the view in the same render, and that block still
  // reads the selection from before it.
  let adoptedThisRender = false;
  if (
    seenTarget.channelId !== initialChannelId ||
    seenTarget.messageId !== timelineMessageId ||
    seenTarget.addressed !== addressed
  ) {
    // Chat becoming the page again (Back onto `/chat`, a Message action from
    // the Directory) is a target even when the address names what the docked
    // panel last kept: a pick beside the page may have moved on from it.
    const arrived = addressed && !seenTarget.addressed;
    const ownDrop =
      initialChannelId === null &&
      droppedChannelId !== null &&
      seenTarget.channelId === droppedChannelId;
    const channelMoved =
      (seenTarget.channelId !== initialChannelId || arrived) && !ownDrop;
    const messageArrived =
      timelineMessageId !== null && seenTarget.messageId !== timelineMessageId;
    setSeenTarget({
      channelId: initialChannelId,
      messageId: timelineMessageId,
      addressed,
    });
    if (ownDrop) setDroppedChannelId(null);
    const channelShown =
      initialChannelId !== null &&
      (initialChannelId === selectedChannelId ||
        (selectedChannelId === null && initialChannelId === activeChannelId));
    const adopt =
      (channelMoved && !channelShown) ||
      (messageArrived && timelineMessageId !== pendingMessageId);
    if (adopt) {
      adoptedThisRender = true;
      setAdoption((a) => ({
        count: a.count + 1,
        channel: initialChannelId !== null,
      }));
      setRequestedChannelId(initialChannelId);
      setSelectedChannelId(initialChannelId);
      setChannelTargetDismissed(false);
      setPendingMessageId(timelineMessageId);
      setPendingJumpChannelId(initialChannelId);
      setUnreachableTarget(null);
      setJumpAttempt((n) => n + 1);
    }
  }

  /*
    On a chapter switch the new chapter id lands one commit before the old
    chapter's channel list is cleared (`FrappProvider` drops the query cache
    in an effect that runs after this one), so the open channel would be
    written under the new chapter's key. Writes wait until the list changes.
  */
  const lastChannelWrite = useRef({
    chapterId: lastChannelChapter,
    list: channels,
    staleList: null as typeof channels | null,
  });
  useEffect(() => {
    const guard = lastChannelWrite.current;
    if (guard.chapterId !== lastChannelChapter) {
      // A claim arriving (null to an id) is not a switch: the list is the
      // same chapter's.
      if (activeChapterId !== null && guard.chapterId !== "sole") {
        guard.staleList = guard.list;
      }
      guard.chapterId = lastChannelChapter;
    }
    guard.list = channels;
    if (!activeChannelId || channels === guard.staleList) return;
    guard.staleList = null;
    const open = channels.find((ch) => ch.id === activeChannelId);
    if (!open) return;
    writeLastChannel(
      userId,
      lastChannelChapter,
      activeChannelId,
      isDirectChannel(open) ? "direct" : "channels",
    );
  }, [activeChannelId, userId, activeChapterId, lastChannelChapter, channels]);

  const activeChannel = useMemo(
    () => channels.find((ch) => ch.id === activeChannelId) ?? null,
    [channels, activeChannelId],
  );

  /*
    The panel and the open conversation agree on the list (#3774).

    Moving between the Messages page and `/chat` drops a selection of the
    other kind, so each lands on its own last conversation. Adjusted during
    render, keyed on the view, so the old conversation never paints beside
    the new list. Beside a tool page there is no list to agree with, so the
    conversation that was open stays docked, whichever kind it is (#5946).

    Anything else that opens the other kind (a link, a notification, a
    search hit or a bookmark into a DM off Messages) moves the address
    instead (the address sync below), so a DM is read with its list beside
    it.
  */
  const [seenView, setSeenView] = useState(view);
  if (seenView !== view) {
    setSeenView(view);
    const selected = selectedChannelId
      ? channels.find(
          (ch) => ch.id === selectedChannelId || ch.name === selectedChannelId,
        )
      : undefined;
    if (
      !adoptedThisRender &&
      selected &&
      isDirectChannel(selected) !== directView &&
      !toolBeside
    ) {
      setSelectedChannelId(null);
    }
  }
  const activeView: ChatView | null = activeChannel
    ? isDirectChannel(activeChannel)
      ? "direct"
      : "channels"
    : null;

  // A 1:1 DM has no list worth showing: its two members are the header's own
  // title and the viewer.
  const showMemberList = !!activeChannel && activeChannel.type !== "DM";
  // Radix never reports a close it did not cause, so a sheet the window
  // outgrew, or whose channel became a 1:1 DM, is closed here, during render
  // (React's pattern for state derived from a change). Left open in state, it
  // would pop back up by itself on the next narrowing.
  if (membersSheetOpen && (isWideChat || !showMemberList)) {
    setMembersSheetOpen(false);
  }

  // DM channels are stored as `dm-<uuidA>-<uuidB>`; the header, the composer
  // placeholder and the sidebar must all show the resolved title instead.
  const activeChannelDescription = channelDescription(
    activeChannel?.description,
  );
  const activeChannelName = useMemo(() => {
    if (!activeChannel) return "";
    return directChannelDisplayName(
      {
        name: activeChannel.name,
        type: activeChannel.type,
        member_ids: activeChannel.member_ids ?? [],
      },
      userId,
      memberNames,
    );
  }, [activeChannel, userId, memberNames]);

  // Same resolution as `activeChannelName`, for any channel — a search hit in
  // another channel has to be labelled with the name a member would recognise,
  // and a DM's stored `dm-<uuidA>-<uuidB>` is not it.
  //
  // Built once as a Map rather than a `channels.find` per lookup: this is called
  // per rendered search hit per render, and the shell already keeps
  // `levelByChannelId` in exactly this shape a few lines up.
  const channelTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of channels) {
      map.set(
        ch.id,
        directChannelDisplayName(
          { name: ch.name, type: ch.type, member_ids: ch.member_ids ?? [] },
          userId,
          memberNames,
        ),
      );
    }
    return map;
  }, [channels, userId, memberNames]);
  const channelNameFor = useCallback(
    (channelId: string) => channelTitles.get(channelId) ?? null,
    [channelTitles],
  );
  // Search's In and From pickers (#3958). `channels` is what
  // `GET /v1/channels` served, so it is exactly what the member can read,
  // hidden DMs included: they stay searchable, as they stay readable by id.
  const searchChannels = useMemo(
    () =>
      [...channelTitles]
        .map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [channelTitles],
  );
  const searchMembers = useMemo(
    () =>
      Object.entries(memberNames)
        // `memberLabel`, not the raw name: a member who never set one holds
        // `''`, which would be a blank first row that Enter picks.
        .map(([id, name]) => ({ id, label: memberLabel(name, id) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [memberNames],
  );

  // The same predicate the push worker uses (#2771). An exact-name match could
  // pick a group DM a member named "announcements" once the real channel is
  // renamed, and send the officer's /announce there.
  const announcementsChannel = useMemo(
    () =>
      channels.find((ch) =>
        isAnnouncementChannel({
          name: ch.name,
          type: ch.type,
          is_read_only: ch.is_read_only ?? null,
        }),
      ) ?? null,
    [channels],
  );
  const announcementsChannelId = announcementsChannel?.id ?? null;
  // `/announce` is withheld from a member the server would refuse there: that
  // channel's `can_post`, from the same gate the send goes through (#3414).
  // Only an explicit `false` withholds it. With no announcements channel the
  // command stays, so dispatch can say the channel is missing rather than
  // the member being told they lack permission.
  const canAnnounce = announcementsChannel?.can_post !== false;

  // Backs `@member` resolution for member-targeted slash commands (/points).
  // Reads the roster projection rather than the full member list: `matchMember`
  // only ever touches `user_id` and `display_name`, so the fat profile put every
  // member's email, bio and city on the chat page to match a name (#986).
  const membersQuery = useChapterRoster();
  // Which `@`-tokens in the timeline really pinged someone (`useMentionChips`):
  // the roster above and the chapter's role names.
  const mentionRoles = useMentionRoles();
  const mentionChipTargets = useMemo<MentionChipTargets>(
    () => ({
      members: membersQuery.data
        ? asArray<MentionCandidate>(membersQuery.data)
        : undefined,
      roleNames: mentionRoles.data?.map((role) => role.name),
    }),
    [membersQuery.data, mentionRoles.data],
  );
  const resolveMember = useMemo<ResolveMember>(() => {
    const list = asArray<DirectoryMember>(membersQuery.data);
    return (token: string) => matchMember(list, token);
  }, [membersQuery.data]);

  const channel = useChatChannel(activeChannelId);
  // Adjusted while rendering, as React's "storing information from previous
  // renders" does, rather than in an effect: the next render resolves no
  // active channel, so this runs once per channel lost.
  if (channel.unavailable && activeChannelId !== null && lostChannel === null) {
    setLostChannel({
      selected: selectedChannelId,
      view,
      chapter: lastChannelChapter,
    });
  }
  // Whether this server has GIF search set up (#4631); the composer's GIF
  // button waits on it.
  const gifs = useGifAvailability();
  // The top bar's connection pill says what this channel's realtime transport
  // is doing, folded with the app's own connection state, so the header no
  // longer draws a pill of its own (`spec/ui/resilience/connection-state.md`
  // § One indicator).
  // Only a conversation on screen speaks for the connection pill: the panel
  // stays mounted out of sight for the sidebar's list (#5946), and a chat
  // nobody can see must not say "Reconnecting…" over Chapter settings.
  useReportOpenChatTransport(
    shown && activeChannelId ? channel.connection : null,
  );
  const { toast } = useToast();

  // The member's own arrangement of the rail (#2877): pins, folds, filters.
  // A failed read leaves the default arrangement, which hides nothing.
  const sidebarPreferences = useSidebarPreferences();
  // A hook option, not `mutate`'s per-call `onError`, which fires only for the
  // latest write on the hook. The write has already put the list back on the
  // server's state; this says so.
  const sidebarWriteOptions = useMemo(
    () => ({
      onError: () =>
        toast({
          title: SIDEBAR_SAVE_FAILED_TITLE,
          description: SIDEBAR_SAVE_FAILED_BODY,
        }),
    }),
    [toast],
  );
  const { mutate: setChannelPinned } = useSetChannelPinned(sidebarWriteOptions);
  const { mutate: setSectionCollapsed } =
    useSetSidebarSectionCollapsed(sidebarWriteOptions);
  const { mutate: setSidebarFilter } = useSetSidebarFilter(sidebarWriteOptions);
  const sidebarControls = useMemo<ChannelSidebarControls>(() => {
    return {
      preferences: sidebarPreferences,
      mutedChannelIds,
      quietsPlainUnread: quietsUnread,
      onSetPinned: (channel, pinned) =>
        setChannelPinned({ channelId: channel.id, pinned }),
      onSetCollapsed: (sectionKey, collapsed) =>
        setSectionCollapsed({ sectionKey, collapsed }),
      onSetFilters: (change) => setSidebarFilter(change),
      onClearFilters: () =>
        setSidebarFilter({ unread_only: false, hide_muted: false }),
    };
  }, [
    sidebarPreferences,
    mutedChannelIds,
    quietsUnread,
    setChannelPinned,
    setSectionCollapsed,
    setSidebarFilter,
  ]);
  // Stable for the timeline's load-at-top effect, which lists it as a
  // dependency; the outcome is the hook's `olderError`/`hasOlder` to report.
  const { loadOlder, loadNewer } = channel;
  const loadOlderHistory = useCallback(() => {
    void loadOlder();
  }, [loadOlder]);

  // The viewer's block list, applied on top of the server's mask (#2313). The
  // server masks what it serves, but a row that arrived over the Realtime echo
  // was never evaluated, so every row is classified here from its provenance,
  // this list and this session's clearances (`use-thread-block-list.ts`). The
  // timeline draws only what this lets through; `BlockListNotice` says when
  // rows are held.
  const { blockList, blockState, thread } = useThreadBlockList(
    channel.messages,
    userId,
  );
  // A blocked member's `typing` broadcast still arrives; in a DM the indicator
  // would say they are writing to the viewer (#2496).
  const typingUsers = visibleTypingUsers(
    channel.typingUsers,
    blockState,
    userId,
  );
  const typingLine = typingLabel(typingUsers, typistLabelFor);
  // Someone who joined after the roster loaded, typing or posting here, is
  // named a moment later rather than left as `Member 2f4a1c` (#4493).
  useRosterCatchUp(channel.typingUsers, channel.messages);
  // The rows drawn in full: what every surface beside the timeline that prints
  // a message's author or words reads (the Pinned panel and its count). A
  // tombstoned row carries a blocked member's words whenever an echo put them
  // back, and a held row is one the list cannot vouch for yet, so neither may
  // reach a surface that has no tombstone of its own.
  const shownMessages = useMemo(
    () =>
      thread.rows
        .filter((row) => row.visibility === "visible")
        .map((row) => row.message),
    [thread.rows],
  );
  // Every row the timeline draws, tombstones included: what a jump can reach.
  const drawnMessageIds = useMemo(
    () => new Set(thread.rows.map((row) => row.message.id)),
    [thread.rows],
  );
  // Pins the block list keeps off the Pinned panel, counted so the panel says
  // so rather than reading as "nothing pinned": a blocked member's (drawn as a
  // tombstone), and ones it cannot vouch for yet (held, not drawn at all).
  const hiddenPins = useMemo(
    () => ({
      // Through `pinnedMessages`, so a deleted parent still drawn for its
      // replies is no more a pin here than on the panel.
      blocked: pinnedMessages(
        thread.rows
          .filter((row) => row.visibility === "tombstone")
          .map((row) => row.message),
      ).length,
      // A deleted message is not drawn either, but it is gone, not held.
      held: channel.messages.filter(
        (message) =>
          message.is_pinned &&
          !message.is_deleted &&
          !drawnMessageIds.has(message.id),
      ).length,
    }),
    [thread.rows, channel.messages, drawnMessageIds],
  );
  // `@Frapp` from this channel's composer (#4713): the question is asked, not
  // sent, and its answer is drawn here for this member alone, under the
  // message that is newest now. Null for a member without Ask.
  const channelAsk = useChannelAsk();
  const askTurns = useChannelAskTurns(activeChannelId);
  const newestRow = thread.rows.at(-1)?.message ?? null;
  const newestRowKey = newestRow
    ? (newestRow.client_message_id ?? newestRow.id)
    : null;
  const composerAsk = useMemo(
    () =>
      channelAsk && activeChannelId
        ? {
            busy: channelAsk.busy,
            send: (question: string) =>
              channelAsk.send(activeChannelId, question, newestRowKey),
          }
        : null,
    [channelAsk, activeChannelId, newestRowKey],
  );
  // A thread's reply box can't ask Frapp (the answer is drawn in the channel),
  // so it refuses a reply that would have been a question, by the same
  // reading the composer makes. While it is not yet known whether this
  // member has Ask, such a reply is held rather than posted.
  const askAccess = useChannelAskAccess();
  const replyAskRefusalFor = useMemo(() => {
    if (askAccess === "no") return undefined;
    const names = spacedMentionNames(
      membersQuery.data ?? [],
      (mentionRoles.data ?? []).map((role) => role.name),
    );
    return (text: string) => replyAskRefusal(text, names, askAccess);
  }, [askAccess, membersQuery.data, mentionRoles.data]);
  const unblockFlow = useUnblockFlow();
  const maskedRefresh = useMaskedRefresh();
  const { requestUnblock, reloadMaskedCopies } = unblockFlow;
  const handleUnblock = useCallback(
    (senderId: string) => {
      void requestUnblock(senderId, nameFor(senderId));
    },
    [nameFor, requestUnblock],
  );
  const handleReloadMasked = useCallback(
    (senderId: string) => {
      void reloadMaskedCopies(senderId);
    },
    [reloadMaskedCopies],
  );

  // Report and Block from a row's More menu (#2687), the rules mobile's
  // actions sheet uses, with the same `DepartedMembers` bookkeeping.
  const blockFlow = useBlockFlow();
  const { requestBlock } = blockFlow;
  const [departed, setDeparted] = useState<DepartedMembers>(() =>
    noDepartedMembers(activeChapterId),
  );
  const departedIds = departedIn(departed, activeChapterId);
  const isMember = useMemo(
    () =>
      rosterMembership(
        { byId: memberNames, isPending: rosterPending, isError: rosterError },
        departedIds,
      ),
    [memberNames, rosterPending, rosterError, departedIds],
  );
  const handleBlock = useCallback(
    (message: ChatMessage) => {
      const senderId = message.sender_id;
      if (!senderId) return;
      void requestBlock({
        userId: senderId,
        // The name the menu item showed, which falls back to an imported
        // row's `author_name` where the roster has no entry yet.
        name: resolveAuthorName(message, nameFor),
        inDirectory: isMember(senderId) === true,
      }).then((result) => {
        if (result !== "not-a-member") return;
        setDeparted((previous) =>
          withDeparted(previous, activeChapterId, senderId),
        );
      });
    },
    [activeChapterId, isMember, nameFor, requestBlock],
  );
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  // The message the Forward dialog is open on (#4907), or null.
  const [forwardTarget, setForwardTarget] = useState<ForwardTarget | null>(
    null,
  );
  const handleForward = useCallback(
    (message: ChatMessage) => {
      // The row offered Forward (`canForwardMessage`), so this is always a
      // target; the copy is what the card will draw, masked as the row's is.
      setForwardTarget(
        forwardTargetOf(message, true, blockState, userId ?? null) ?? null,
      );
    },
    [blockState, userId],
  );
  // Whose full profile is open (#3726): a popout's View profile opens the
  // directory's own sheet by `users.id`. The id outlives the close so the
  // sheet keeps its member through its exit animation instead of blanking.
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  // A sender's name or photo, an `@` chip, or a member-list row opens a small
  // profile popout beside it first (#4593), as Discord's user popout does;
  // the sheet is its View profile. Kept after the close for the exit
  // animation, like the sheet's id. A row's popout opens to the row's left,
  // as Discord's member list does.
  const [popout, setPopout] = useState<{
    userId: string;
    anchor: MemberPopoutAnchor;
    side: "left" | "right";
  } | null>(null);
  const [popoutOpen, setPopoutOpen] = useState(false);
  // Read by the Members popover's outside-click and focus guards, which run
  // between renders: a popout stacked over the list must not close the list.
  // A layout effect, because the popout moves focus in its own (passive)
  // mount effect, which must already see it. The profile is not stacked: it
  // docks over the chat column, under the list, so opening it closes the
  // list (`openProfileSheet`).
  const stackedOverMembersRef = useRef(false);
  useLayoutEffect(() => {
    stackedOverMembersRef.current = popoutOpen;
  }, [popoutOpen]);
  // The dialogs and forms above load on first open; fetch them once the
  // page is idle so that first open rarely waits (#3716).
  // The composer's editor is wanted sooner, as soon as there is a channel,
  // so its fetch starts now (#5050).
  useEffect(() => {
    preloadComposer();
    afterFirstPaint(preloadChatPanels);
  }, []);
  const openProfileSheet = useCallback((memberUserId: string) => {
    setProfileUserId(memberUserId);
    setProfileOpen(true);
    // The profile docks over the chat column (Paul, 2026-11-19: no side
    // cards); the Members list it may have come from would float over it.
    setMembersSheetOpen(false);
  }, []);
  // The popout beside the clicked element; the sheet only when a caller has
  // no element to anchor to.
  const openPopout = useCallback(
    (
      memberUserId: string,
      anchor: HTMLElement | undefined,
      side: "left" | "right",
    ) => {
      if (!anchor) {
        openProfileSheet(memberUserId);
        return;
      }
      setPopout({ userId: memberUserId, anchor: anchorFor(anchor), side });
      setPopoutOpen(true);
    },
    [openProfileSheet],
  );
  const openProfile = useCallback(
    (memberUserId: string, anchor?: HTMLElement) =>
      openPopout(memberUserId, anchor, "right"),
    [openPopout],
  );
  // A row sits at the window's right edge, so its popout opens leftward.
  const openProfileFromList = useCallback(
    (memberUserId: string, anchor?: HTMLElement) =>
      openPopout(memberUserId, anchor, "left"),
    [openPopout],
  );
  const handleReport = useCallback(
    (message: ChatMessage) => {
      const canBlock = !!userId && canBlockSender(message, userId, isMember);
      const name = resolveAuthorName(message, nameFor);
      setReportTarget({
        messageId: message.id,
        onBlock: canBlock ? () => handleBlock(message) : undefined,
        blockLabel: canBlock ? blockActionLabel(name) : null,
      });
    },
    [handleBlock, isMember, nameFor, userId],
  );

  // A custom role can hold `channels:manage` without also being a chapter
  // admin — same gate `chat-admin-page.tsx` computes for its own page-level
  // `<Can>`, done inline here since this is a per-row boolean, not a whole
  // surface to hide.
  const permissionsQuery = useMyPermissions();
  const permissionsPayload = permissionsQuery.data;
  const canManageChannel = can(
    "channels:manage",
    permissionsPayload?.permissions,
  );
  // New channel takes `channels:create` as well (#5849), or the form would
  // fail on save for a role holding `channels:manage` alone.
  const canCreateChannels = canCreateChannel(permissionsPayload?.permissions);

  // Chat timeouts (#6006): Time out on a message's sender, in a channel, for
  // a viewer holding `members:timeout`; and the viewer's own timeout, which
  // takes the composer's place in a channel.
  const timeOutHere = timeOutOfferedIn(
    can("members:timeout", permissionsPayload?.permissions),
    activeChannel,
  );
  const [timeoutTarget, setTimeoutTarget] = useState<TimeoutTarget | null>(
    null,
  );
  const handleTimeOut = useCallback(
    (message: ChatMessage) => {
      if (!message.sender_id) return;
      setTimeoutTarget({
        userId: message.sender_id,
        name: resolveAuthorName(message, nameFor) ?? "this member",
      });
    },
    [nameFor],
  );
  const myTimeout = useMyChatTimeout();
  const timeoutNow = useNowDate();
  // Chat mutes (#6334): Mute in #channel beside Time out, for a viewer
  // holding `members:mute`; and the viewer's own mute here, whose banner
  // takes the composer's place as a timeout's does (a timeout's first: it
  // reaches every channel, and says until when).
  const muteHere = muteOfferedIn(
    can("members:mute", permissionsPayload?.permissions),
    activeChannel,
  );
  const [muteTarget, setMuteTarget] = useState<MuteTarget | null>(null);
  const muteChannelId = activeChannel?.id ?? null;
  const muteChannelName = activeChannel?.name ?? "";
  const muteAction = useMemo(
    () =>
      muteHere && muteChannelId
        ? {
            label: CHAT_MUTE_COPY.menu,
            onSelect: (message: ChatMessage) => {
              if (!message.sender_id) return;
              setMuteTarget({
                userId: message.sender_id,
                name: resolveAuthorName(message, nameFor) ?? "this member",
                channel: { id: muteChannelId, name: muteChannelName },
              });
            },
          }
        : undefined,
    [muteHere, muteChannelId, muteChannelName, nameFor],
  );
  const timeoutNotice =
    chatTimeoutNotice(myTimeout.data, activeChannel, timeoutNow) ??
    chatMuteNotice(myTimeout.data?.mutes, activeChannel);

  // Chat backgrounds (#3973): the open channel's, for the menu's picker.
  const channelBackground = useChatBackground(activeChannel?.id ?? null);
  const setChannelBackground = useSetChannelBackground();
  const chapterBackground = useChapterChatBackground();
  // One mutation serves whichever channel is open, so a failed save on one
  // channel must not show its error (or its pending state) on the next.
  const resetChannelBackground = setChannelBackground.reset;
  useEffect(() => {
    resetChannelBackground();
  }, [activeChannel?.id, resetChannelBackground]);
  const chapterLetters = useChapterLetters();

  // The composer's + card forms (#3865, #3983): what each holds, per
  // channel, kept until it posts or is discarded (`use-plus-drafts.ts`).
  const plusDrafts = usePlusDrafts();
  // The full event editor, opened by the card's Event form's More options
  // with what was typed carried over, or by a Find a time card's Schedule
  // with that time (#6335). Its card posts in the channel it came from
  // (#3773).
  const [eventEditor, setEventEditor] = useState<EventEditorOpening | null>(
    null,
  );
  // The Service hours form's writes are paid-ops (#841); the dialog takes its
  // host's gate, as on the Service page.
  const hoursGate = useSubscriptionGate();
  const openCommandForm = useCallback(
    (command: SlashCommand, args: string): CommandFormOutcome => {
      if (!activeChannelId) return null;
      // Unknown until the read lands, and the server enforces it either way,
      // so only a loaded grant without it refuses before a form opens.
      const roleRefuses = (
        permissions: readonly string[],
        verb: string,
        gerund: string,
      ) => {
        if (
          !permissionsPayload ||
          canAll([...permissions], permissionsPayload.permissions)
        ) {
          return false;
        }
        toast({
          title: `You can't ${verb}`,
          description: `Your role doesn't include ${gerund}. An officer can add it in Settings.`,
          variant: "destructive",
        });
        return true;
      };
      if (command.name === "task") {
        if (parseTaskArgs(args).ok) return null;
        // A bare `/task` (or the card's row) opens the Task picker, which
        // links a task any member can see (#5772); only typed details,
        // which make a new one, need the create grant.
        if (
          args.trim().length > 0 &&
          roleRefuses(TASK_CREATE_PERMISSIONS, "create tasks", "creating tasks")
        ) {
          return "refused";
        }
        // Typed details replace the form's draft; a bare `/task` (or the
        // card's row) opens on the draft the form already holds.
        if (args.trim().length > 0) {
          const { assigneeToken, ...prefill } = taskFormPrefill(args);
          const assignee = assigneeToken ? resolveMember(assigneeToken) : null;
          plusDrafts.seed(
            activeChannelId,
            "task",
            taskDraftFrom(prefill, assignee?.user_id ?? ""),
          );
        }
        return "opened";
      }
      // `/hours` and `/points` open their forms only when picked or typed
      // bare: a half-typed one-liner keeps the parser's precise refusal, since
      // neither form has a field for what the member got wrong.
      if (command.name === "hours") {
        if (args.trim().length > 0) return null;
        if (
          roleRefuses(
            PLUS_MENU_PERMISSIONS.hours,
            "log service hours",
            "logging service hours",
          )
        ) {
          return "refused";
        }
        return "opened";
      }
      if (command.name === "points") {
        if (args.trim().length > 0) return null;
        if (
          roleRefuses(
            PLUS_MENU_PERMISSIONS.points,
            "adjust points",
            "adjusting points",
          )
        ) {
          return "refused";
        }
        return "opened";
      }
      if (command.name === "poll") {
        if (parsePollArgs(args).ok) return null;
        // No role check: `/poll` lets any member post a poll today, and
        // whether it should is #3007's open call. The + menu offers Poll
        // only to `polls:create`, as the phone's + does.
        if (args.trim().length > 0) {
          plusDrafts.seed(activeChannelId, "poll", pollDraftFromArgs(args));
        }
        return "opened";
      }
      if (command.name !== "event") return null;
      if (parseEventArgs(args).ok) return null;
      if (
        roleRefuses(
          PLUS_MENU_PERMISSIONS.event,
          "create events",
          "creating events",
        )
      ) {
        return "refused";
      }
      if (args.trim().length > 0) {
        plusDrafts.seed(
          activeChannelId,
          "event",
          eventQuickDraftFrom(eventFormPrefill(args)),
        );
      }
      return "opened";
    },
    [activeChannelId, permissionsPayload, plusDrafts, resolveMember, toast],
  );

  // A + menu form's write, read as the typed command's is: a refusal stays
  // in the form (which says so and keeps the draft), and a committed write
  // with a lost card, or an unknown outcome, gets the command's own notice.
  //
  // The chat-core calls report a lost answer themselves, as unconfirmed. A
  // throw here comes from their cache bookkeeping, usually after the request
  // went out, so the write may have committed (#1718's class). It reads as
  // unconfirmed too, never as failed: the form closes rather than inviting a
  // resubmit under a fresh key, which would write it twice.
  const postFromForm = useCallback(
    async (
      commandName: "event" | "task" | "hours" | "points" | "link",
      post: () => Promise<DispatchResult>,
    ): Promise<DispatchResult> => {
      let result: DispatchResult;
      try {
        result = await post();
      } catch (error) {
        Sentry.captureException(error, {
          tags: { plus_menu_form: commandName },
        });
        result = {
          ok: true,
          unconfirmed: true,
          warning: FORM_UNCONFIRMED_WARNING[commandName],
        };
      }
      if (
        result.ok &&
        (result.warning || result.unconfirmed || result.resolved)
      ) {
        notifyDispatchOutcome(toast, FORM_SUBJECT[commandName], result);
      }
      return result;
    },
    [toast],
  );

  // Each + card form (#3983), for the composer to draw in its card. A form
  // opens on its kept draft, reports every edit back, and posts into the
  // channel the card is open in; the card closes with the composer's
  // per-channel key, so that is always the channel the draft belongs to.
  const renderPlusForm = useCallback(
    (
      command: PlusMenuCommand,
      card: { close: () => void; back: () => void },
    ): ReactNode => {
      if (!activeChannelId) return null;
      const channelId = activeChannelId;
      // Passed beside the spread: React refuses a `key` spread into JSX.
      const key = `${command}:${plusDrafts.version(channelId, command)}`;
      const kept = {
        onDraftChange: (draft: unknown) =>
          plusDrafts.save(channelId, command, draft),
        onDone: () => {
          plusDrafts.drop(channelId, command);
          card.close();
        },
      };
      const discard = () => {
        plusDrafts.drop(channelId, command);
        card.back();
      };
      switch (command) {
        case "poll":
          return (
            <PollForm
              key={key}
              {...kept}
              initialDraft={
                plusDrafts.get<PollDraft>(channelId, "poll") ?? emptyPollDraft()
              }
              onDiscard={discard}
              onPost={async (poll) => {
                const result = await channel.sendPoll(channelId, poll);
                // Posted, but this device couldn't finish saving it: the same
                // non-destructive notice `/poll` gives, so nobody posts it
                // twice.
                if (result.ok && result.warning) {
                  toast({ title: "Poll posted", description: result.warning });
                }
                return result;
              }}
            />
          );
        case "find_time":
          return (
            <FindTimeForm
              key={key}
              {...kept}
              initialDraft={
                plusDrafts.get<FindTimeFormDraft>(channelId, "find_time") ??
                emptyFindTimeDraft()
              }
              onDiscard={discard}
              onPost={async (card) => {
                const result = await channel.sendFindTime(channelId, card);
                // As the poll form: posted, but not saved on this device.
                if (result.ok && result.warning) {
                  toast({
                    title: "Find a time posted",
                    description: result.warning,
                  });
                }
                return result;
              }}
            />
          );
        case "event":
          return (
            <EventQuickForm
              key={key}
              {...kept}
              initialDraft={plusDrafts.get<EventQuickDraft>(channelId, "event")}
              onDiscard={discard}
              onPost={(input) =>
                postFromForm("event", () => channel.postEvent(channelId, input))
              }
              onMoreOptions={(draft) => {
                // The draft stays until the editor creates the event, so
                // cancelling the editor loses nothing either.
                plusDrafts.save(channelId, "event", draft);
                setEventEditor(eventEditorFromQuickDraft(channelId, draft));
                card.close();
              }}
            />
          );
        case "task": {
          const taskDraft = plusDrafts.get<TaskDraft>(channelId, "task");
          return (
            <TaskPlusView
              key={key}
              startNew={taskDraft !== undefined}
              canCreate={
                !!permissionsPayload &&
                canAll(
                  [...TASK_CREATE_PERMISSIONS],
                  permissionsPayload.permissions,
                )
              }
              nameOf={(id) => nameFor(id) ?? memberFallbackLabel(id)}
              onLink={(task) =>
                postFromForm("link", () => channel.linkTask(channelId, task))
              }
              onDone={card.close}
              renderForm={() => (
                <TaskForm
                  {...kept}
                  initialDraft={taskDraft}
                  onDiscard={discard}
                  onPost={(input) =>
                    postFromForm("task", () =>
                      channel.postTask(channelId, input),
                    )
                  }
                />
              )}
            />
          );
        }
        case "hours":
          return (
            <LogHoursForm
              key={key}
              {...kept}
              layout="card"
              initialDraft={plusDrafts.get<HoursDraft>(channelId, "hours")}
              gate={hoursGate}
              // Chat has no notice of its own for this gate (the Service
              // page shows one).
              showSubscriptionNotice
              onCancel={discard}
              submitToChannel={(input) =>
                postFromForm("hours", () => channel.postHours(channelId, input))
              }
            />
          );
        case "points":
          return (
            <PointsAdjustmentForm
              key={key}
              {...kept}
              layout="card"
              initialDraft={plusDrafts.get<PointsDraft>(channelId, "points")}
              onCancel={discard}
              submitToChannel={(input) =>
                postFromForm("points", () =>
                  channel.postPointsAdjustment(channelId, input),
                )
              }
            />
          );
      }
    },
    [
      activeChannelId,
      channel,
      hoursGate,
      nameFor,
      permissionsPayload,
      plusDrafts,
      postFromForm,
      toast,
    ],
  );
  const plusDraftsHere = useMemo(
    () => plusDrafts.markedFor(activeChannelId),
    [plusDrafts, activeChannelId],
  );

  // What the composer's + offers beside Attach a file (#3865), and whether
  // the member's role may use each: `"loading"` until the read lands, so a row
  // isn't blamed on the role before it does, and `"unknown"` if it failed.
  // A read paused offline before it ever landed can't answer either, and
  // stays `pending` rather than erroring, so it counts as failed here.
  const permissionsFailed =
    permissionsQuery.isError ||
    (permissionsQuery.fetchStatus === "paused" && !permissionsPayload);
  const commandForms = useMemo(
    (): PlusMenuForm[] =>
      plusMenuForms(
        PLUS_MENU_COMMANDS,
        permissionsPayload?.permissions,
        permissionsFailed,
      ),
    [permissionsPayload, permissionsFailed],
  );

  // Memoised because the timeline hands it to the virtualizer's header
  // context, and a new element every render would re-render that row.
  const channelStartNode = useMemo(
    () =>
      activeChannel ? (
        <ChannelStart
          channel={activeChannel}
          displayName={activeChannelName}
          canEdit={canManageChannel}
        />
      ) : undefined,
    [activeChannel, activeChannelName, canManageChannel],
  );

  // Bookmarks (#462). One chapter-wide query backs both the panel and every
  // row's toggle state, so the two can never disagree about what is saved.
  const bookmarksQuery = useBookmarks();
  const bookmarks = useMemo(
    () => asArray<BookmarkEntry>(bookmarksQuery.data),
    [bookmarksQuery.data],
  );
  const bookmarkedMessageIds = useBookmarkedMessageIds();
  const scheduleMessage = useScheduleMessage();
  const bookmarkMessage = useBookmarkMessage();
  const unbookmarkMessage = useUnbookmarkMessage();
  const handleToggleBookmark = useCallback(
    (messageId: string, next: boolean) => {
      // Both routes are idempotent server-side, so a double-tap or a retry is
      // a no-op rather than an error — no in-flight guard is needed here.
      //
      // A failure is NOT swallowed, though. There is no optimistic write, so a
      // failed save leaves the chip reading "Save" exactly as if nothing had
      // been tapped — the member gets silence and concludes the feature is
      // broken. The sibling control in this same header (notification level)
      // already surfaces its failure as a `role="alert"`; this follows it.
      if (next) bookmarkMessage.mutate(messageId);
      else unbookmarkMessage.mutate(messageId);
    },
    [bookmarkMessage, unbookmarkMessage],
  );
  // "Remind me about this" (#4957). Unlike Save, nothing on the row shows
  // the reminder, so both outcomes toast, as Slack confirms its own.
  const setMessageReminder = useSetMessageReminder();
  const setMessageReminderAsync = setMessageReminder.mutateAsync;
  const handleRemind = useCallback(
    (messageId: string, remindAt: Date) => {
      // Per call, because `mutate`'s per-call callbacks run only for the
      // latest call.
      void setMessageReminderAsync({ messageId, remindAt }).then(
        () =>
          toast({
            title: "Reminder set",
            description: reminderSetDescription(remindAt),
          }),
        () =>
          toast({
            variant: "destructive",
            description: "Couldn't set the reminder. Try again.",
          }),
      );
    },
    [setMessageReminderAsync, toast],
  );
  const bookmarkWriteFailed =
    bookmarkMessage.isError || unbookmarkMessage.isError;
  const resetBookmarkMessage = bookmarkMessage.reset;
  const resetUnbookmarkMessage = unbookmarkMessage.reset;
  // Cleared on a channel switch, mirroring the notification-level control
  // beside it. Both mutations live at the shell level and TanStack keeps
  // `isError` set until the next attempt, so without this one failed save
  // pins "Bookmark not saved" into every channel header for the rest of the
  // session — an alert that outlives its cause is worse than none.
  useEffect(() => {
    resetBookmarkMessage();
    resetUnbookmarkMessage();
  }, [activeChannelId, resetBookmarkMessage, resetUnbookmarkMessage]);

  const { confirm, confirmDialog } = useConfirmDialog();
  // Delete message and Close poll (#3794) are both destructive, so both ask
  // first through one flow: the copy is the action's, and a failure was
  // already toasted by the chat-core action, so it is swallowed here.
  // Mobile's equivalent is `confirmDestructive`.
  const confirmThen = useCallback(
    (
      copy: { title: string; description: string; confirmLabel: string },
      action: () => Promise<void>,
    ): Promise<void> =>
      // Resolves once the member has answered and the write is done, so the
      // thread panel can re-read a parent it acted on (#4034). Never rejects.
      (async () => {
        const confirmed = await confirm({ ...copy, tone: "destructive" });
        if (!confirmed) return;
        try {
          await action();
        } catch {
          // The chat-core action already toasted the failure.
        }
      })(),
    [confirm],
  );
  const deleteMessage = channel.delete;
  // `threadRootId`: a thread reply's, so the write lands in its thread's
  // cache (#4034); omitted for a timeline row.
  const handleDeleteMessage = useCallback(
    (messageId: string, threadRootId?: string | null) =>
      confirmThen(
        {
          title: DELETE_MESSAGE_CONFIRM_TITLE,
          description: DELETE_MESSAGE_CONFIRM_BODY,
          confirmLabel: DELETE_MESSAGE_CONFIRM_LABEL,
        },
        () => deleteMessage(messageId, threadRootId),
      ),
    [confirmThen, deleteMessage],
  );
  const closePoll = channel.closePoll;
  const handleClosePoll = useCallback(
    (messageId: string, threadRootId?: string | null) =>
      confirmThen(
        {
          title: CLOSE_POLL_CONFIRM_TITLE,
          description: CLOSE_POLL_CONFIRM_BODY,
          confirmLabel: CLOSE_POLL_CONFIRM_LABEL,
        },
        () => closePoll(messageId, threadRootId),
      ),
    [confirmThen, closePoll],
  );
  const closeCard = channel.closeCard;
  // Close sign-ups and Close form (#3926) ask first, each in its own words.
  const handleCloseCard = useCallback(
    (
      messageId: string,
      threadRootId: string | null | undefined,
      kind: ClosableCardKind,
    ) =>
      confirmThen(
        kind === "form"
          ? {
              title: CLOSE_FORM_CONFIRM_TITLE,
              description: CLOSE_FORM_CONFIRM_BODY,
              confirmLabel: CLOSE_FORM_CONFIRM_LABEL,
            }
          : kind === "find_time"
            ? {
                title: CLOSE_FIND_TIME_CONFIRM_TITLE,
                description: CLOSE_FIND_TIME_CONFIRM_BODY,
                confirmLabel: CLOSE_FIND_TIME_CONFIRM_LABEL,
              }
            : {
                title: CLOSE_SIGNUP_CONFIRM_TITLE,
                description: CLOSE_SIGNUP_CONFIRM_BODY,
                confirmLabel: CLOSE_SIGNUP_CONFIRM_LABEL,
              },
        () => closeCard(messageId, threadRootId, kind),
      ),
    [confirmThen, closeCard],
  );
  // A Find a time card's Schedule (#6335): New event, filled in with the
  // card's title, details and that time in the viewer's zone. The card is
  // linked once the event exists (`onCreated` below); leaving the editor
  // links nothing.
  const openFindTimeSchedule = useCallback<ScheduleFindTime>(
    (message, optionId) => {
      const payload = readFindTimePayload(message);
      const option = payload?.options.find((each) => each.id === optionId);
      if (!payload || !option) return;
      const draft = findTimeEventDraft(payload, option);
      setEventEditor({
        open: true,
        channelId: message.channel_id,
        name: draft.name,
        description: draft.description,
        startAt: isoToLocalInput(draft.startsAt),
        endAt: isoToLocalInput(draft.endsAt),
        findTime: {
          messageId: message.id,
          optionId,
          threadRootId: message.thread_root_id ?? null,
        },
      });
    },
    [],
  );
  const handleTimelineCloseCard = useCallback(
    (messageId: string, kind: ClosableCardKind) =>
      handleCloseCard(messageId, undefined, kind),
    [handleCloseCard],
  );

  const setNotificationLevel = useSetChannelNotificationLevel();

  // `useSetChannelNotificationLevel` is ONE mutation instance for the whole
  // shell, and TanStack keeps `isError` set until the next `mutate()`. Passing
  // it straight through pinned a "could not save" alert onto every channel for
  // the rest of the session after a single failure — a confident, wrong claim
  // about channels the member never touched. Scope it to the channel the failed
  // write was actually for. Do not `reset()` on channel change: wiring that
  // effect to `isError` cleared the alert on the channel that failed, and an
  // unconditional reset detached in-flight writes. `failedChannelId ===
  // activeChannel.id` is enough — returning to the failed channel still
  // shows the error, which is honest.
  const failedChannelId = setNotificationLevel.isError
    ? setNotificationLevel.variables?.channelId
    : undefined;

  // Hide conversation (#2303).
  //
  // Each hide awaits its own `mutateAsync` promise rather than passing
  // callbacks to `mutate`. The mutation is one instance for the whole shell,
  // and TanStack v5 runs per-call callbacks only for the latest call, so a
  // second hide confirmed while the first was in flight would drop the first
  // one's selection reset and its failure. A failure toasts at once: a hide
  // can start from the rail on a DM that is not open, where no header line
  // would ever be seen.
  const leaveChannelAsync = useLeaveChannel().mutateAsync;
  const hideConversation = useCallback(
    (channelId: string) => {
      leaveChannelAsync(channelId).then(
        // The hidden DM stays in `channels` (flagged), so without this the
        // selection would keep it open and on the rail. Only if the member
        // is still on it: they may have moved on while the write was out.
        () =>
          setSelectedChannelId((current) =>
            current === channelId ? null : current,
          ),
        () =>
          toast({
            title: HIDE_CONVERSATION_FAILED_TITLE,
            description: HIDE_CONVERSATION_FAILED_BODY,
          }),
      );
    },
    [leaveChannelAsync, toast],
  );
  // The rail's Hide asks first, in the shell's own dialog; the header menu's
  // asks in its panel. Both land in `hideConversation`.
  const hideFromRail = useCallback(
    (target: ChatChannel) => {
      void (async () => {
        const confirmed = await confirm({
          title: hideConversationConfirmTitle(
            channelNameFor(target.id) ?? target.name,
          ),
          description: HIDE_CONVERSATION_CONFIRM_BODY,
          confirmLabel: HIDE_CONVERSATION_CONFIRM_ACTION,
          // Not destructive: nothing is deleted, and the body says so.
          tone: "default",
        });
        if (confirmed) hideConversation(target.id);
      })();
    },
    [confirm, channelNameFor, hideConversation],
  );
  // Picking a DM from the rail's Hidden conversations group is opening it
  // again yourself, which is what clears a hide: `POST /v1/channels/dm` with
  // the other member does it server-side, and its refetch moves the row back.
  // The thread opens at once either way, since a hidden DM stays readable.
  const reopenDm = useGetOrCreateDm();

  // Opening a channel stamps the read cursor, and so does hiding a DM (#2303:
  // a hidden row must leave no badge), and so does the rail's right-click
  // Mark as read. So does a message from someone else landing in the open
  // channel while the tab is visible (#3698: `useChatActivityHandler`, which
  // the shell's `useChatRealtimeBinding` wires, re-stamps the channel claimed
  // below). Those are the only things that move it, and the only things that
  // clear the badges above. Without it the rail lights up on first load and never goes out,
  // which is worse than the dead badge this slice replaced: it would show
  // every channel as permanently unread.
  // `spec/behavior/chat/README.md` § Read Receipts: opening stamps to server
  // `now()`; there is no mark-read-to-a-message.
  const markRead = useMarkChannelRead();
  const markReadMutate = markRead.mutate;
  const markReadAsync = markRead.mutateAsync;
  // The timeline's "New messages" pill's Mark as read (#6052). Opening already
  // stamped the cursor; this stamps it again for anything since, and the pill
  // takes its divider away.
  const markActiveChannelRead = useCallback(() => {
    if (activeChannelId) markReadMutate(activeChannelId);
  }, [activeChannelId, markReadMutate]);
  /*
    Only while the thread is on screen. Below `lg` the list and the thread are
    one screen each, and a member back on the list (the arrow, `Esc`, the
    browser's Back, #3824) is not looking at the channel: still claimed, a
    message landing in it was stamped read before they ever saw it, so the
    nav's Chat row never lit and the channel came back read. Leaving the
    thread for the list runs the cleanup, which stamps it read on the way out as leaving
    a channel always has; coming back claims and stamps it again. From `lg`
    up the thread is on screen whenever the panel is, and `narrowPane`
    changes nothing. The panel itself can be out of sight while mounted
    (`shown`: closed beside a page, behind Chapter settings), and then
    nothing is on screen to read.
  */
  const threadOnScreen = shown && (twoColumns || narrowPane === "thread");
  // The stamp that opens the visit is sent further down, beside the visit's
  // "New messages" mark, which takes its answer (#6081).
  useEffect(() => {
    if (!activeChannelId || !threadOnScreen) return;
    const releaseViewed = claimViewedChannel(activeChannelId);
    // Stamp again on the way out, so messages that arrived while the channel
    // was open do not resurface as unread. Mobile does the same on blur.
    return () => {
      releaseViewed();
      markReadMutate(activeChannelId);
    };
  }, [activeChannelId, threadOnScreen, markReadMutate]);

  // The rail row's right-click menu (owner, 2026-11-06). Which rows a channel
  // offers is `channelRowActions`' call in `@repo/hooks`, scoped to the
  // member's permissions; these are what each one does.
  const router = useRouter();
  const deleteChannelFlow = useDeleteChannelFlow(confirm);
  // Its own mutation instance, not the header's: sharing one moved the
  // header's `isError`/`variables` to whichever channel the rail last changed
  // (clearing the open channel's "not saved" alert) and locked the header
  // while a rail write was pending.
  const setRailNotificationLevelAsync =
    useSetChannelNotificationLevel().mutateAsync;
  const rowActions = useMemo<ChannelRowActions>(
    () => ({
      permissions: permissionsPayload?.permissions,
      onMarkRead: (channelId) => markReadMutate(channelId),
      notificationLevelFor: (channelId) => levelByChannelId.get(channelId),
      notificationLevelSource: (channelId) =>
        levelSourceByChannelId.get(channelId),
      // The header's alert only shows on the open channel, and a rail change
      // is usually to one that isn't, so a failure toasts. Per call, because
      // `mutate`'s per-call `onError` runs only for the latest call.
      onSetNotificationLevel: (channelId, level) =>
        void setRailNotificationLevelAsync({ channelId, level }).catch(() =>
          toast({
            variant: "destructive",
            description: "Couldn't change notifications. Try again.",
          }),
        ),
      onCopyLink: (channelId) => {
        const url = `${window.location.origin}${chatDeepLink({ channelId })}`;
        void (async () => {
          try {
            // Inside the try: without a secure context `navigator.clipboard`
            // is undefined and the call throws before any promise exists.
            await navigator.clipboard.writeText(url);
            toast({ description: "Link copied" });
          } catch {
            toast({
              variant: "destructive",
              title: "Copy failed",
              description: "Open the channel and copy the address bar.",
            });
          }
        })();
      },
      onEdit: (channelId) => router.push(channelSettingsPath(channelId)),
      onDelete: (channelId) => {
        const name =
          channels.find((c) => c.id === channelId)?.name ?? "this channel";
        void deleteChannelFlow({ id: channelId, name }, () =>
          setSelectedChannelId((current) =>
            current === channelId ? null : current,
          ),
        );
      },
    }),
    [
      permissionsPayload?.permissions,
      markReadMutate,
      levelByChannelId,
      levelSourceByChannelId,
      setRailNotificationLevelAsync,
      toast,
      router,
      channels,
      deleteChannelFlow,
    ],
  );

  // Drag to reorder the rail (#4178), for `channels:manage` only. Each write
  // shows at once and goes back if it fails; the toast says so, per call.
  const reorderChannelsAsync = useReorderChannels().mutateAsync;
  const reorderCategoriesAsync = useReorderCategories().mutateAsync;
  const railReorder = useMemo<ChannelReorderControls | undefined>(() => {
    if (!canManageChannel) return undefined;
    const failed = () =>
      toast({
        variant: "destructive",
        title: REORDER_SAVE_FAILED_TITLE,
        description: REORDER_SAVE_FAILED_BODY,
      });
    return {
      onReorderChannels: (categoryId, channelIds) =>
        void reorderChannelsAsync({
          category_id: categoryId,
          channel_ids: channelIds,
        }).catch(failed),
      onReorderCategories: (categoryIds) =>
        void reorderCategoriesAsync(categoryIds).catch(failed),
    };
  }, [canManageChannel, reorderChannelsAsync, reorderCategoriesAsync, toast]);

  // New channel from a rail heading's + (#3838): the Chat settings panel,
  // started in that heading's category. `undefined` is closed; `null` is the
  // default Channels group.
  const [createChannelIn, setCreateChannelIn] = useState<
    string | null | undefined
  >(undefined);

  // Unread and mention counts come from `GET /v1/channels/unread`, never from a
  // local re-derivation: the server excludes the viewer's own and deleted
  // messages and treats a never-opened channel as entirely unread, so a second
  // definition would disagree on exactly those cases
  // (`spec/behavior/chat/README.md` § Read Receipts).
  const unreadQuery = useChannelUnreadCounts();
  /*
    Direct messages read like the phone's Messages screen (#3774): newest
    conversation first, each with its last line, worded by the rule both
    clients share (`channelPreviewLine`; spec/behavior/chat/README.md
    § Channel list previews). The channels rail draws neither and is always
    in the chapter's order (#5947), so the read runs for Direct messages
    alone.

    The list waits for the read's first answer behind its skeleton, as the
    phone's does, so the rows never re-sort under the pointer. After that the
    last good answer stands: a background refetch that fails keeps its data,
    and so the order and the lines. A hidden DM has no latest row (the server
    leaves it out), so it gets no line rather than a false "No messages yet".
  */
  const latestQuery = useChannelLatestMessages({ enabled: directView });
  const latestRows = latestQuery.data;
  // The rows' times read this clock, so "4:46 PM" becomes "Yesterday" on a
  // tab left open: identical refetches keep `latestRows` stable (#5519).
  const now = useNowDate();
  // Settled once it has data, has failed, or isn't fetching at all (paused
  // offline, or never enabled for want of a chapter): only a first read in
  // flight holds the list.
  const latestSettled =
    latestRows !== undefined ||
    latestQuery.isError ||
    latestQuery.fetchStatus !== "fetching";
  const directLatest = useMemo(() => {
    if (!directView || !latestRows) return undefined;
    const byId = new Map(latestRows.map((row) => [row.channel_id, row]));
    const at = new Map<string, string>();
    const previews = new Map<string, string>();
    // Each row's time and, on the viewer's own last line, the server's sent
    // or read check (#5519).
    const meta = new Map<string, ConversationRowMeta>();
    for (const channel of directChannels) {
      if (channel.hidden) continue;
      const latest = byId.get(channel.id);
      if (latest) {
        at.set(channel.id, latest.created_at);
        meta.set(channel.id, {
          time: formatConversationTime(latest.created_at, now),
          timeLabel: formatTimestampFull(latest.created_at),
          readStatus: conversationReadStatus(latest, userId),
        });
      }
      previews.set(
        channel.id,
        latest
          ? channelPreviewLine(latest, {
              isOneToOne: channel.type === "DM",
              viewerId: userId,
              nameOf: (author) => resolveAuthorName(author, nameFor),
              fallbackLabel: (author) =>
                resolveAuthorLabel(author, nameFor, null),
            })
          : NO_MESSAGES_PREVIEW,
      );
    }
    return { at, previews, meta };
  }, [directView, latestRows, directChannels, userId, nameFor, now]);
  // A failed fetch must not read as "everything is read". `ChannelList` maps
  // an absent row to zero, so handing it an empty map on error would render
  // every row calm and unbadged — telling a member they have no @-mentions at
  // the exact moment we cannot know. `sidebarUnreadCounts` gives `undefined`
  // then ("no counts"), which the rail shows as neither read nor unread, and
  // which the sidebar's Unread only filter reads as unknown. Mobile's s04 uses
  // the same helper.
  const unreadByChannelId = useMemo(
    () =>
      sidebarUnreadCounts({
        data: unreadQuery.data,
        isError: unreadQuery.isError,
      }),
    [unreadQuery.data, unreadQuery.isError],
  );

  // The slash gate reads `enabled_modules` from the member view, not the
  // officer-only config, which errors for every member below President and so
  // hid their module commands for good (#2957). It fails closed while that read
  // is loading or errored (#310): the palette shows its loading and error
  // states, and the composer refuses a typed module command until it resolves.
  // The server refuses a disabled module's write either way (#2993); this gate
  // is what lets the member hear it before a round trip.
  const moduleGate = useChapterModuleGateState();
  const isModuleEnabled = moduleGate.isModuleEnabled;
  const slashCommandsStatus = moduleGate.status;
  const onRetrySlashCommands = moduleGate.retry;

  /**
   * The message the composer's next send replies to (#489).
   *
   * An id, not the message: `channel.messages` is the live copy, so deriving
   * the strip from it below means an edit, a delete or a reaction on the parent
   * is reflected in what the member sees they are replying to. A snapshot taken
   * at click time would quote text that no longer exists.
   *
   * Carries its **channel** alongside the message id, so a target can never
   * outlive the channel it was staged in. `chat.service.ts` 400s a
   * `reply_to_id` naming a message in another channel, and clearing on the
   * switch paths alone is not enough to prevent that: the deep-link effect sets
   * `selectedChannelId` directly without going through any switch handler.
   * Scoping makes it structural rather than a cleanup every future switch path
   * has to remember.
   */

  const [replyTarget, setReplyTarget] = useState<{
    channelId: string;
    messageId: string;
  } | null>(null);
  // Channel-scoped: the notice belongs to the channel the jump was attempted
  // in, so it never follows the member into a channel the message was never in.
  // A pending jump whose target is loaded but held by the block list (#2313):
  // not a miss, and nothing to page history for. It shows the
  // same dismissible notice with words that are true, over any earlier miss's.
  // A loaded target that isn't drawn because it was deleted is neither: the
  // conversation leaves a deleted message out, so there is nothing to reach.
  const pendingTargetUndrawn =
    pendingMessageId !== null &&
    (!pendingJumpChannelId || pendingJumpChannelId === activeChannelId) &&
    !drawnMessageIds.has(pendingMessageId)
      ? channel.messages.find((message) => message.id === pendingMessageId)
      : undefined;
  const pendingTargetDeleted = pendingTargetUndrawn?.is_deleted === true;
  const pendingTargetHeld =
    pendingTargetUndrawn !== undefined && !pendingTargetDeleted;
  const showUnreachableNotice =
    pendingTargetHeld ||
    (unreachableTarget !== null &&
      unreachableTarget.channelId === activeChannelId);
  // A jump paging older history toward its target (#1571). Said out loud
  // because it can take a few seconds, and a silent wait reads as a dead row.
  const showSeekingNotice =
    !showUnreachableNotice &&
    seekingMessageId !== null &&
    seekingMessageId === pendingMessageId &&
    (!pendingJumpChannelId || pendingJumpChannelId === activeChannelId);
  // Pins are a navigation affordance, not a list: the popover's rows were
  // rendered as buttons but `onJump` was never wired, so every one of them was
  // inert. The timeline exposes the scroll, the shell owns the wiring.
  const timeline = useRef<MessageTimelineHandle | null>(null);
  const jumpToMessage = useCallback((messageId: string) => {
    const reached = timeline.current?.scrollToMessage(messageId);
    // Keyboard focus has to go somewhere the scroll can't take away. Every
    // trigger that lands here is inside the virtualized timeline or inside a
    // popover that closes behind the jump, so `react-virtuoso` unmounts the
    // focused element the moment the list scrolls and focus falls to `<body>` —
    // the next Tab starts from the top of the document. The landmark is the
    // destination anyway, and #396 made it focusable for exactly this.
    if (reached) document.getElementById("chat-timeline")?.focus();
  }, []);

  // Every jump — a search hit, a bookmark, a `?message=` deep link — takes the
  // same route: `pendingMessageId` + the jump effect below. Including a target
  // in the channel already open.
  //
  // The same-channel case used to scroll directly, on the reasoning that no
  // channel switch had to be waited for. That was wrong in the way that matters
  // most here: `scrollToMessage` cannot reach a message outside the loaded
  // window, so for any target older than the backfill it did nothing at all,
  // said nothing, and left nothing pending to retry. Search exists to reach old
  // messages, so that was the common case, not the edge — an inert row of
  // exactly the kind `spec/ui/design-system/README.md` §5 rule 2 bans. One path
  // for every case means the unreachable-target handling below covers them all.
  const jumpToChannelMessage = useCallback(
    (channelId: string, messageId: string) => {
      if (channelId !== activeChannelId) {
        setSelectedChannelId(channelId);
        setChannelTargetDismissed(false);
        // Search and bookmarks both read live rows while `useChannels()` serves
        // up to its `staleTime`, so a target can legitimately name a channel
        // the cached list has never seen (a DM opened moments ago). Without
        // this the id fails `channels.some(...)`, `activeChannelId` quietly
        // falls back to #general, and the member lands somewhere they did not
        // ask for with the jump stranded. The deep-link path already forces
        // this refetch for the same reason.
        void refetchChannels();
      }
      setUnreachableTarget(null);
      setPendingMessageId(messageId);
      setPendingJumpChannelId(channelId);
      setJumpAttempt((n) => n + 1);
      // A jump into another conversation is a step Back returns from
      // (#6041); `message=` comes off once it lands. One in the open
      // conversation moves nothing, since that removal would leave the same
      // address as the entry under it.
      if (addressed && channelId !== activeChannelId) {
        pushAddress({
          [CHAT_CHANNEL_PARAM]: channelId,
          [CHAT_THREAD_PARAM]: null,
          [CHAT_MESSAGE_PARAM]: messageId,
        });
      }
      // Below `lg` the thread column may be off-screen. Jumping into a
      // `display:none` column consumes the target — `scrollToMessage` finds the
      // index, reports success, and the pending state clears — while nothing
      // visibly happens, so the link reads as broken.
      setNarrowPane("thread");
    },
    [activeChannelId, refetchChannels, addressed],
  );

  // The channel's effective notification level, or `null` when it is not known
  // yet. Read once here because two places need it: the mute mark beside the
  // channel name, and the panel behind `⋯`.
  const activeChannelLevel = activeChannelId
    ? (levelByChannelId.get(activeChannelId) ?? null)
    : null;

  // The "1 important message" strip (#4186). The server decides what counts
  // and what was seen; the timeline reports what scrolled onto the screen.
  // Below `lg` the channel list can cover the timeline; rows behind it are on
  // no one's screen.
  const threadOnScreenRef = useRef(threadOnScreen);
  useEffect(() => {
    threadOnScreenRef.current = threadOnScreen;
  }, [threadOnScreen]);
  const important = useImportantMessages(activeChannelId, channel.messages, {
    isOnScreen: () => threadOnScreenRef.current,
  });
  const { next: nextImportant, markSeen: markImportantSeen } = important;
  const jumpToImportant = useCallback(() => {
    if (!nextImportant || !activeChannelId) return;
    markImportantSeen([nextImportant.id]);
    jumpToChannelMessage(activeChannelId, nextImportant.id);
  }, [nextImportant, activeChannelId, markImportantSeen, jumpToChannelMessage]);

  /** Search hit (#469) — the panel carries the channel on every row. */
  const jumpToSearchHit = useCallback(
    (hit: ChatSearchHit) => jumpToChannelMessage(hit.channelId, hit.message.id),
    [jumpToChannelMessage],
  );

  /**
   * Bookmark (#462). The Bookmarks panel is chapter-wide, unlike the in-channel
   * pins panel, so its rows routinely target another channel — the same shape
   * as a search hit, and now the same code path.
   */
  const jumpToBookmark = jumpToChannelMessage;

  // A pending target jumps once that message is present in the loaded window.
  //
  // A miss keeps the target pending — a message that arrives later still gets
  // its jump, which is the behaviour deep links have always had — but it no
  // longer keeps *quiet* about it. `scrollToMessage` now reports reachability,
  // so a miss sets the notice rendered in the header below and a later hit
  // clears it. Silence was survivable for pins (a pin you can see is loaded by
  // definition) and is not for search or bookmarks, whose whole job is reaching
  // messages beyond the loaded window: every such row looked inert.
  //
  // A miss with older history still to load pages back for it first (#1571),
  // one page per run of this effect, up to `JUMP_MAX_OLDER_PAGES`. Each page
  // changes `channel.messages` or settles `isLoadingOlder`, and either re-runs
  // this, so the loop needs no timer. The notice is the fallback, not the
  // normal path: the target is further back than the bound, the channel's
  // history ran out without it, or the read failed.
  useEffect(() => {
    if (!pendingMessageId) return;
    // A named channel target must resolve to it first — a message id paired
    // with one channel would be nonsense to look up in another. No channel
    // was named (message-only link): proceed against whatever channel ended
    // up active.
    if (
      pendingJumpChannelId !== null &&
      activeChannelId !== pendingJumpChannelId
    ) {
      return;
    }
    if (channel.isLoading) return;
    /*
      The timeline withholds its rows — and with them `<Virtuoso>` — until the
      viewer resolves (#2243), and `scrollToMessage` reports honestly that it
      could not scroll when there is no virtualizer attached. Without this the
      jump would run into that window and read the `false` as "this message is
      outside the loaded window", paging older history for it and then
      painting the unreachable notice over a message that is in fact loaded.

      A warm cold-start with `?message=` hits it squarely: `seedFirstChunk`
      writes the tail straight into the query cache, so `channel.isLoading` is
      already false above while `GET /v1/users/me` is still in flight. `userId`
      is in the dependency list below so the resolve re-runs the jump, which is
      the half that makes returning here a deferral rather than a silent drop.

      `liveUserId`, deliberately not the cached-or-live `userId` (#2249). What
      this guard needs is the *live window*, not an identity: it pages older
      history and then reports the target unreachable when `scrollToMessage`
      misses, and the cached tail is 30 rows that by
      definition predate the cache being written — so a deep link to a message
      posted while the member was away would miss against it and paint that
      copy over a message the backfill is seconds from delivering. It clears
      itself when the backfill lands, but a screen reader has already been told.
      See the note beside `liveUserId` for why this is a proxy and what
      replaces it.
    */
    if (!liveUserId) return;
    // Loaded but held: the block list cannot vouch for it yet, so the timeline
    // has no row to scroll to (#2313). That is not a miss, so nothing is set
    // here; `pendingTargetHeld` says so in the notice instead, and
    // `drawnMessageIds` below re-runs this once the list lets the row through.
    if (pendingTargetHeld) return;
    if (pendingTargetDeleted) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- this effect reports the outcome of the jump, like every setter below it
      setSeekingMessageId(null);
      setUnreachableTarget({
        messageId: pendingMessageId,
        channelId: activeChannelId,
        reason: "deleted",
      });
      return;
    }
    const jumped = timeline.current?.scrollToMessage(pendingMessageId) ?? false;
    if (jumped) {
      setPendingMessageId(null);
      setPendingJumpChannelId(null);
      setUnreachableTarget(null);
      setSeekingMessageId(null);
      return;
    }
    // The timeline could not load, so there is nothing to scroll or page:
    // say that, not that the message is gone.
    if (channel.loadError) {
      setSeekingMessageId(null);
      setUnreachableTarget({
        messageId: pendingMessageId,
        channelId: activeChannelId,
        reason: "unloaded",
      });
      return;
    }
    // Per channel as well as per request: a message-only link runs in
    // whichever channel is active, and a budget spent in one must not starve
    // the next.
    const seek = jumpSeek.current;
    if (
      seek.attempt !== jumpAttempt ||
      seek.messageId !== pendingMessageId ||
      seek.channelId !== activeChannelId
    ) {
      jumpSeek.current = {
        attempt: jumpAttempt,
        messageId: pendingMessageId,
        channelId: activeChannelId,
        pages: 0,
        caughtUp: false,
        forwardFailed: false,
      };
    }
    // The first move is forward, not back. A target can be newer than the
    // cache as easily as older — a notification for a message posted during a
    // Realtime gap — and paging back for it would spend the budget in the
    // wrong direction and then call it gone. One read of what arrived after
    // the newest row settles that; the tick re-runs this when it adds nothing.
    if (!jumpSeek.current.caughtUp) {
      const request = jumpSeek.current;
      request.caughtUp = true;
      setUnreachableTarget(null);
      setSeekingMessageId(pendingMessageId);
      void loadNewer().then((read) => {
        // A failed forward read leaves "newer than the cache" unchecked, so
        // no verdict below may claim the message is gone or further back.
        if (read === null) request.forwardFailed = true;
        setSeekTick((n) => n + 1);
      });
      return;
    }
    const { pages } = jumpSeek.current;
    // A failure from before this request (a scroll-up that failed) does not
    // stop it trying; only a page this request asked for does.
    const failed = channel.olderError && pages > 0;
    if (channel.hasOlder && pages < JUMP_MAX_OLDER_PAGES && !failed) {
      setUnreachableTarget(null);
      setSeekingMessageId(pendingMessageId);
      if (!channel.isLoadingOlder) {
        jumpSeek.current.pages += 1;
        void loadOlder();
      }
      return;
    }
    setSeekingMessageId(null);
    setUnreachableTarget({
      messageId: pendingMessageId,
      channelId: activeChannelId,
      reason:
        failed || jumpSeek.current.forwardFailed
          ? "error"
          : channel.hasOlder
            ? "far"
            : "missing",
    });
  }, [
    pendingMessageId,
    activeChannelId,
    pendingJumpChannelId,
    channel.isLoading,
    channel.loadError,
    channel.messages,
    channel.hasOlder,
    channel.isLoadingOlder,
    channel.olderError,
    loadOlder,
    loadNewer,
    seekTick,
    drawnMessageIds,
    pendingTargetHeld,
    pendingTargetDeleted,
    jumpAttempt,
    liveUserId,
  ]);

  /**
   * Stages an inline reply, normalized to the root message (`replyTargetId` in
   * `@repo/chat-core/message-actions` says why it is client-side, and why one
   * hop is enough).
   */
  // Where a summary's line, or a link to a reply (#4975), asked a thread to
  // scroll. Dropped whenever a thread is opened or closed any other way, the
  // address's own moves included, so it never replays.
  const [threadJump, setThreadJump] = useState<{
    messageId: string;
    nonce: number;
  } | null>(() =>
    initialThreadId && initialMessageId
      ? { messageId: initialMessageId, nonce: 1 }
      : null,
  );
  // The open message thread (#3785), keyed to its channel so switching
  // channels closes it rather than showing another channel's thread.
  const [openThread, setOpenThread] = useState<{
    channelId: string;
    rootId: string;
  } | null>(() =>
    initialThreadId && initialChannelId
      ? { channelId: initialChannelId, rootId: initialThreadId }
      : null,
  );
  // Leaving the channel closes its thread, so coming back shows the timeline
  // (state adjusted during render, React's pattern for a reset on a prop).
  // Not while the thread's channel is the one being switched to and the
  // cached list hasn't brought it in yet: All threads (#4960) opens a thread
  // in a channel that may be new to this tab, and its refetch lands after.
  if (
    openThread &&
    activeChannel &&
    openThread.channelId !== activeChannel.id &&
    openThread.channelId !== selectedChannelId
  ) {
    setOpenThread(null);
    setThreadJump(null);
  }
  // The address's thread (#6041): a link or a reload opens it, and Back or
  // Forward onto an entry with another thread, or none, follows it. Adjusted
  // while rendering, as the channel's target is above; a thread this panel
  // opened or closed itself already matches, so it changes nothing.
  const [seenThreadId, setSeenThreadId] = useState(initialThreadId);
  if (seenThreadId !== initialThreadId) {
    setSeenThreadId(initialThreadId);
    if (initialThreadId !== (openThread?.rootId ?? null)) {
      setThreadJump(null);
      setOpenThread(
        initialThreadId && initialChannelId
          ? { channelId: initialChannelId, rootId: initialThreadId }
          : null,
      );
    }
  }
  // A link to a reply (#4975; `&thread=<root>&message=<reply>`, the phone's
  // `focusMessageId`): the thread opens, and scrolls to the reply. Adjusted
  // while rendering, as the thread is. The thread is opened here too, not
  // only above: a link to a thread the address already named (chat docked
  // beside a tool page, its thread since closed there) changes no thread.
  const addressedReply =
    initialThreadId && initialMessageId
      ? `${initialThreadId}:${initialMessageId}`
      : null;
  const [seenAddressedReply, setSeenAddressedReply] = useState(addressedReply);
  if (seenAddressedReply !== addressedReply) {
    setSeenAddressedReply(addressedReply);
    if (initialThreadId && initialMessageId) {
      const messageId = initialMessageId;
      if (initialChannelId && openThread?.rootId !== initialThreadId) {
        setOpenThread({ channelId: initialChannelId, rootId: initialThreadId });
      }
      setThreadJump((previous) => ({
        messageId,
        nonce: (previous?.nonce ?? 0) + 1,
      }));
      setNarrowPane("thread");
    }
  }
  // The chat column, and the live composer's attach path, for the drop
  // target over the column (#4143).
  const chatColumnRef = useRef<HTMLElement | null>(null);
  const dropAttachRef = useRef<((files: File[]) => void) | null>(null);
  const threadRootId =
    openThread && openThread.channelId === activeChannel?.id
      ? openThread.rootId
      : null;
  /*
    The address follows the conversation (#6041; `spec/ui/web-dashboard/
    README.md` § Addresses). On `/chat` and `/messages` the open conversation
    and thread are the page, so what is on screen is written back:

    - a pick, a thread opened, or All threads pushes, so Back walks them;
    - a thread closed (its X, back arrow or Escape) goes Back when this tab
      opened it, and otherwise replaces the address with the conversation;
    - a landing (a bare `/chat`, the list's fallback after a delete or a
      hide) replaces in place, so the entry names what it shows;
    - the other kind's conversation moves the path too: a DM is read on
      Messages with its list beside it, and a channel on `/chat`. A link that
      named the wrong kind replaces; a pick pushes.

    A move the address made (Back, a link) was adopted while rendering, so by
    the time this runs the screen already names what the address does and
    nothing is written. While the router still owes its props the address
    (a `popstate`, a push or a navigation in flight), it waits for them.
  */
  // A move between `/chat` and `/messages` the sync asked the router for:
  // until the route is the kind it asked for (or `KIND_NAVIGATION_MS`
  // passes), the address in the window is the old route's.
  const kindNavigation = useRef<{ view: ChatView; at: number } | null>(null);
  const selectionUnresolved =
    selectedChannelId !== null &&
    activeChannel !== null &&
    activeChannel.id !== selectedChannelId &&
    activeChannel.name !== selectedChannelId;
  useEffect(() => {
    const paneStep = paneEntryToAddress.current;
    if (!addressed || toolBeside) return;
    if (kindNavigation.current !== null) {
      const pending = kindNavigation.current;
      if (
        pending.view !== view &&
        performance.now() - pending.at < KIND_NAVIGATION_MS
      ) {
        return;
      }
      kindNavigation.current = null;
    }
    const url = new URL(window.location.href);
    const inAddress = {
      channel: url.searchParams.get(CHAT_CHANNEL_PARAM),
      thread: url.searchParams.get(CHAT_THREAD_PARAM),
    };
    // The router hasn't handed this address to the panel yet.
    if (
      inAddress.channel !== initialChannelId ||
      inAddress.thread !== initialThreadId
    ) {
      return;
    }
    // A link to a channel the member can't reach keeps its note, and its id
    // is taken off the address, so a reload or a copy doesn't repeat it.
    if (requestedChannelMissing) {
      if (inAddress.channel === null) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is the external system this effect follows; the drop and its record are one act
      setDroppedChannelId(inAddress.channel);
      replaceAddress({
        [CHAT_CHANNEL_PARAM]: null,
        [CHAT_THREAD_PARAM]: null,
        [CHAT_MESSAGE_PARAM]: null,
      });
      return;
    }
    if (!activeChannel || !activeView || selectionUnresolved) return;
    const kindPath = activeView === "direct" ? MESSAGES_ROUTE : "/chat";
    const rightPath =
      isMessagesRoute(url.pathname) === (activeView === "direct");
    const names =
      inAddress.channel === activeChannel.id ||
      inAddress.channel === activeChannel.name;
    if (names && inAddress.thread === threadRootId) {
      if (!rightPath) {
        kindNavigation.current = { view: activeView, at: performance.now() };
        router.replace(
          addressWith(`${kindPath}${url.search}`, {
            [CHAT_CHANNEL_PARAM]: activeChannel.id,
          }),
          { scroll: false },
        );
      } else if (inAddress.channel !== activeChannel.id) {
        replaceAddress({ [CHAT_CHANNEL_PARAM]: activeChannel.id });
      }
      return;
    }
    if (names && threadRootId === null) {
      closeAddress([CHAT_THREAD_PARAM]);
      return;
    }
    const changes = {
      [CHAT_CHANNEL_PARAM]: activeChannel.id,
      [CHAT_THREAD_PARAM]: threadRootId,
      [CHAT_MESSAGE_PARAM]: null,
    };
    // A landing the address doesn't name yet (a bare address, the list's
    // fallback after a delete) is written where it is; anything else the
    // member opened is a step.
    const inPlace = selectedChannelId === null && !names;
    if (!rightPath) {
      kindNavigation.current = { view: activeView, at: performance.now() };
      const to = addressWith(`${kindPath}${url.search}`, changes);
      if (inPlace) router.replace(to, { scroll: false });
      else router.push(to, { scroll: false });
      return;
    }
    if (inPlace) {
      replaceAddress(changes);
      return;
    }
    // A thread opened over the conversation: below `lg`, Back from it lands
    // on the conversation, not the list.
    if (names && !isDesktopShell) markConversationEntry();
    if (paneStep) replacePushedCopy(changes);
    else pushAddress(changes);
  }, [
    addressed,
    toolBeside,
    view,
    activeChannel,
    activeView,
    selectionUnresolved,
    selectedChannelId,
    requestedChannelMissing,
    threadRootId,
    initialChannelId,
    initialThreadId,
    isDesktopShell,
    router,
  ]);
  // After the sync: a pick's pane step is for that commit only.
  useEffect(() => {
    paneEntryToAddress.current = false;
  });
  // `message=` is a one-shot (#6041): off the address once its jump has
  // landed, or been found unreachable, so a reload doesn't jump again.
  useEffect(() => {
    if (!addressed || initialMessageId === null) return;
    // A reply's (#4975) never reaches `pendingMessageId`: it was handed to
    // its thread, so it is settled at once.
    const settled =
      pendingMessageId !== initialMessageId ||
      pendingTargetHeld ||
      unreachableTarget?.messageId === initialMessageId;
    if (settled) consumeAddressParam(CHAT_MESSAGE_PARAM, initialMessageId);
  }, [
    addressed,
    initialMessageId,
    pendingMessageId,
    pendingTargetHeld,
    unreachableTarget,
  ]);
  // What's new in the threads the viewer follows here, for each card
  // (#4297). The open thread is left out: reading it re-reads this.
  const threadUnread = useThreadUnread(
    activeChannelId,
    channel.messages,
    threadRootId,
  );
  const canThreadHere = !!activeChannel && channelAllowsThreads(activeChannel);
  const openThreadFor = useCallback(
    (message: ChatMessage) => {
      if (!activeChannel) return;
      setThreadJump(null);
      setOpenThread({ channelId: activeChannel.id, rootId: message.id });
    },
    [activeChannel],
  );
  const closeThread = useCallback(() => {
    setThreadJump(null);
    setOpenThread(null);
  }, []);
  // A channel reads `#name` in the All threads list; a DM its people.
  const threadChannelLabel = useCallback(
    (channelId: string) => {
      const title = channelTitles.get(channelId);
      if (!title) return null;
      const type = channels.find((ch) => ch.id === channelId)?.type;
      return type === "DM" || type === "GROUP_DM" ? title : `#${title}`;
    },
    [channelTitles, channels],
  );
  // All threads (#4960): a row may name another channel, so switch to it
  // first, as a bookmark's jump does, and open its thread there.
  const openThreadInChannel = useCallback(
    (channelId: string, rootId: string) => {
      if (channelId !== activeChannelId) {
        setSelectedChannelId(channelId);
        setChannelTargetDismissed(false);
        void refetchChannels();
      }
      setThreadJump(null);
      setOpenThread({ channelId, rootId });
      setNarrowPane("thread");
    },
    [activeChannelId, refetchChannels],
  );
  // Threads under their channel in the rail (#5300, Paul 2026-11-17), as the
  // phone draws them since #5277: the same list the header's All threads
  // reads (one query), cut to each channel's active ones by the shared rule.
  // The quiet window runs from when the list was read, which its
  // minute-by-minute re-read keeps current.
  const memberThreadsQuery = useMemberThreads();
  const threadsByChannel = useMemo(
    () =>
      sidebarThreadsByChannel(
        memberThreadsQuery.data,
        memberThreadsQuery.dataUpdatedAt,
      ),
    [memberThreadsQuery.data, memberThreadsQuery.dataUpdatedAt],
  );
  // A thread row is in the channels column, so below `lg` its tap has to
  // navigate as a channel row's does: the thread pane gets its history entry,
  // so Back returns to the list (#3824), and a stale jump notice goes.
  const openRailThread = useCallback(
    (channelId: string, rootId: string) => {
      openThreadInChannel(channelId, rootId);
      openThreadPane();
      setUnreachableTarget(null);
    },
    [openThreadInChannel, openThreadPane],
  );
  const railThreads = useMemo(
    () => ({
      byChannel: threadsByChannel,
      activeRootId: threadRootId,
      nameFor,
      onOpen: openRailThread,
    }),
    [threadsByChannel, threadRootId, nameFor, openRailThread],
  );

  // Catch me up (#3946). Offered only where the server, the president's two
  // switches and the member's `ai:use` all allow it (`useAiSurfaces`, the
  // same answer the phone reads; never in a council), and only on a channel a
  // summary may read: never a DM, a group DM or the audit log. Not while an
  // officer views the chapter as a role: a summary is a POST, which the
  // preview refuses (#4504).
  const catchUpAvailable = useAiSurfaces({ council: useIsCouncil() }).catchUp;
  const previewingRole = useIsRolePreviewActive();
  const canCatchUpHere =
    catchUpAvailable &&
    !previewingRole &&
    !!activeChannel &&
    activeChannel.type !== "DM" &&
    activeChannel.type !== "GROUP_DM" &&
    activeChannel.is_audit_log !== true;
  // How many messages were new when this channel was opened. Opening stamps
  // it read, so the live count is gone by the time a member asks; the server
  // finds the stretch again from this count and the moment of opening.
  const liveUnread = !activeChannelId
    ? null
    : unreadByChannelId
      ? (unreadByChannelId.get(activeChannelId)?.unreadCount ?? 0)
      : null;
  const [arrival, setArrival] = useState<{
    channelId: string | null;
    unread: number | null;
    offerDismissed: boolean;
  }>({ channelId: null, unread: null, offerDismissed: false });
  if (arrival.channelId !== activeChannelId) {
    setArrival({
      channelId: activeChannelId,
      unread: liveUnread,
      offerDismissed: false,
    });
  } else if (arrival.unread === null && liveUnread !== null) {
    // The counts landed after the channel did (a first load).
    setArrival({ ...arrival, unread: liveUnread });
  }
  /*
    The "New messages" divider and pill (#6052) take the count and the
    cursor the same way, once per visit: when the channel changes, and each
    time the thread comes back on screen (below `lg`, back from the channel
    list; the panel shown again), since leaving stamped it read. The stamps
    while it is on screen move neither. A visit that opens before the counts
    first answer takes the first answer.
  */
  const [threadVisit, setThreadVisit] = useState({
    onScreen: threadOnScreen,
    count: 0,
  });
  if (threadVisit.onScreen !== threadOnScreen) {
    setThreadVisit({
      onScreen: threadOnScreen,
      count: threadVisit.count + (threadOnScreen ? 1 : 0),
    });
  }
  const liveCounted: UnreadArrival | null =
    liveUnread === null
      ? null
      : (readArrival(unreadQuery.data, activeChannelId) ?? {
          unread: 0,
          lastReadAt: null,
        });
  const [unreadAtOpen, setUnreadAtOpen] = useState<{
    channelId: string | null;
    visit: number;
    counted: UnreadArrival | null;
  }>({ channelId: null, visit: -1, counted: null });
  if (
    unreadAtOpen.channelId !== activeChannelId ||
    unreadAtOpen.visit !== threadVisit.count
  ) {
    setUnreadAtOpen({
      channelId: activeChannelId,
      visit: threadVisit.count,
      counted: liveCounted,
    });
  } else if (unreadAtOpen.counted === null && liveCounted !== null) {
    setUnreadAtOpen({ ...unreadAtOpen, counted: liveCounted });
  }
  /*
    The stamp that opens the visit (#6081) answers with the cursor and counts
    it replaced. A visit opened with no counts, or on counts that already
    count the channel read (a reload whose first counts answered after the
    stamp), takes that answer, and the divider lands when it arrives unless
    the member has moved (`useNewMessages`). Counts that mark something win:
    they are what the member saw.
  */
  const openVisit = threadVisit.count;
  useEffect(() => {
    if (!activeChannelId || !threadOnScreen) return;
    let current = true;
    markReadAsync({ id: activeChannelId, previous: true })
      .then((answer) => {
        if (!current) return;
        const stamped = readStampArrival(answer, activeChannelId);
        setUnreadAtOpen((held) => {
          if (held.channelId !== activeChannelId || held.visit !== openVisit) {
            return held;
          }
          const counted = adoptStampArrival(held.counted, stamped);
          return counted === held.counted ? held : { ...held, counted };
        });
      })
      // A failed stamp is the mutation's to report; the visit keeps its counts.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [activeChannelId, threadOnScreen, openVisit, markReadAsync]);
  const countedAtOpen =
    unreadAtOpen.channelId === activeChannelId ? unreadAtOpen.counted : null;
  const newMessages = useMemo(
    () => newMessagesMark(countedAtOpen),
    [countedAtOpen],
  );
  const arrivedAt = useRef<{ channelId: string; at: string } | null>(null);
  useEffect(() => {
    arrivedAt.current = activeChannelId
      ? { channelId: activeChannelId, at: new Date().toISOString() }
      : null;
  }, [activeChannelId]);
  const openCatchUpPoint = useCallback(
    (point: ChatCatchUpPoint, scope: CatchUpScope) => {
      if (!activeChannelId) return;
      if (scope.kind === "thread") {
        // A thread's summary is drawn in its thread, so every line, the
        // thread's first message too, opens there and the summary stays.
        setThreadJump((previous) => ({
          messageId: point.message_id,
          nonce: (previous?.nonce ?? 0) + 1,
        }));
        setNarrowPane("thread");
        return;
      }
      if (point.thread_root_id) {
        // A reply lives in its thread, not on the timeline.
        setOpenThread({
          channelId: activeChannelId,
          rootId: point.thread_root_id,
        });
        setThreadJump((previous) => ({
          messageId: point.message_id,
          nonce: (previous?.nonce ?? 0) + 1,
        }));
        setNarrowPane("thread");
        return;
      }
      setOpenThread(null);
      jumpToChannelMessage(activeChannelId, point.message_id);
    },
    [activeChannelId, jumpToChannelMessage],
  );
  const catchUp = useCatchUp({
    activeChannelId,
    activeThreadRootId: threadRootId,
    nameFor,
    onOpenPoint: openCatchUpPoint,
  });
  const startCatchUp = catchUp.start;
  const startChannelCatchUp = useCallback(() => {
    if (!activeChannel) return;
    const unread =
      arrival.channelId === activeChannel.id &&
      arrival.unread &&
      arrivedAt.current?.channelId === activeChannel.id
        ? { count: arrival.unread, as_of: arrivedAt.current.at }
        : null;
    const scope: CatchUpScope = {
      kind: "channel",
      channelId: activeChannel.id,
      unread,
    };
    startCatchUp(scope);
  }, [activeChannel, arrival, startCatchUp]);
  const startThreadCatchUp = useCallback(() => {
    if (!activeChannel || !threadRootId) return;
    startCatchUp({
      kind: "thread",
      channelId: activeChannel.id,
      rootId: threadRootId,
    });
  }, [activeChannel, threadRootId, startCatchUp]);
  const catchUpOfferLine =
    canCatchUpHere &&
    arrival.channelId === activeChannelId &&
    !arrival.offerDismissed &&
    catchUp.openChannelId === null &&
    (arrival.unread ?? 0) >= CHAT_CATCH_UP_OFFER_AT
      ? chatCatchUpOfferLine(arrival.unread ?? 0)
      : null;
  // On a wide window the open thread is a column of its own beside the chat
  // (#4297, as Discord and Slack do on a computer), so the channel stays in
  // view and usable; it takes the members column's place while open, as
  // Discord's does. Narrower, or beside a tool page, it covers the chat
  // column instead (#3785).
  const threadBeside = isWideChat && threadRootId !== null;
  // The members toggle while a thread is beside the chat: the members come
  // back, so the thread closes.
  const showMembersOverThread = () => {
    setOpenThread(null);
    if (membersHidden) {
      setMembersHidden(false);
      persistMembersHidden(false);
    }
  };
  // The thread panel's row writes (#4034): the timeline's own, each told
  // which thread a reply belongs to.
  const {
    react: channelReact,
    unreact: channelUnreact,
    edit: channelEdit,
    removePreview: channelRemovePreview,
    act: channelAct,
  } = channel;
  const threadWrites = useMemo<ThreadRowWrites>(
    () => ({
      react: channelReact,
      unreact: channelUnreact,
      edit: channelEdit,
      delete: handleDeleteMessage,
      removePreview: channelRemovePreview,
      closePoll: handleClosePoll,
      closeCard: handleCloseCard,
      act: channelAct,
    }),
    [
      channelReact,
      channelUnreact,
      channelEdit,
      channelAct,
      channelRemovePreview,
      handleDeleteMessage,
      handleClosePoll,
      handleCloseCard,
    ],
  );
  // The parent as the timeline's cache holds it, kept live by its realtime.
  const heldThreadRoot = useMemo(
    () =>
      threadRootId
        ? (channel.messages.find((message) => message.id === threadRootId) ??
          null)
        : null,
    [channel.messages, threadRootId],
  );

  const startReply = useCallback((message: ChatMessage) => {
    setReplyTarget({
      channelId: message.channel_id,
      messageId: replyTargetId(message),
    });
  }, []);
  const cancelReply = useCallback(() => setReplyTarget(null), []);
  /**
   * Re-stage the reply a refused send carried (#1728). The composer calls this
   * only when it is putting the whole message back into an untouched composer,
   * so nothing else is staged; `current ??` keeps that true if it ever is.
   * Scoped to `activeChannelId` as of the send: the composer calls the copy of
   * this its send closed over, and `<Composer>` is keyed per channel, so a
   * send refused after a switch finds its editor destroyed and restores
   * nothing.
   */
  const restoreReply = useCallback(
    (messageId: string) => {
      if (!activeChannelId) return;
      setReplyTarget(
        (current) => current ?? { channelId: activeChannelId, messageId },
      );
    },
    [activeChannelId],
  );
  /**
   * Whether to offer Reply on rows in this channel at all: where the viewer
   * may post (`channelAllowsReplies`; a quote reply is a post, #3722).
   *
   * Read off the `can_post` the rail carries, which the server derives from
   * the same `canAccessChannel` gate the send goes through. This is a UX
   * pre-filter; the server is the enforcement.
   */
  const canReplyHere = !!activeChannel && channelAllowsReplies(activeChannel);
  /**
   * The staged reply, resolved for the composer's strip.
   *
   * **This, not `replyTarget`, is what a send reads.** The strip the member can
   * see and the `reply_to_id` the send carries come from the *same* derivation,
   * so they cannot disagree — a reply nobody was shown they were sending is
   * ruled out by construction rather than by an effect syncing state back down
   * (which would also be a `setState` in an effect, and is what
   * `react-hooks/set-state-in-effect` is right to refuse).
   *
   * It resolves to `null` only when nothing is staged for *this* channel. A
   * staged target whose parent is not loaded still resolves — to the
   * unavailable variant — so it stays visible and dismissable.
   */
  const replyTo = useMemo(() => {
    if (!replyTarget || replyTarget.channelId !== activeChannelId) return null;
    const parent = channel.messages.find((m) => m.id === replyTarget.messageId);
    // Staged but not in the loaded window — `author: null` renders
    // `QuotedMessage`'s unavailable variant. It must NOT collapse to `null`:
    // the id is still perfectly sendable (the server validates same-channel,
    // which scoping already guarantees), so dropping the strip would leave the
    // member with a reply they can neither see nor dismiss, which then either
    // vanishes from the send or re-attaches when the parent reappears.
    //
    // Reachable, not hypothetical, in two ways: root normalization can target a
    // root older than what `useChatChannel` has loaded so far (#1571), and a
    // refetch can re-window the list under a reply already staged.
    if (!parent) {
      return { id: replyTarget.messageId, author: null, preview: null };
    }
    return {
      id: parent.id,
      author: resolveAuthorLabel(parent, nameFor, userId),
      preview: replyPreviewText(
        withForwardedMasked(parent, blockState, userId),
      ),
      hidden: hiddenQuoteText(parent, blockState, userId),
    };
  }, [
    channel.messages,
    replyTarget,
    activeChannelId,
    nameFor,
    userId,
    blockState,
  ]);

  // A screen-reader announcement for a genuinely new incoming message,
  // decoupled from `#chat-timeline`'s DOM — see the comment on that `role="log"`
  // div for why: `MessageTimeline` virtualizes, so a live region wired to its
  // subtree re-announces old messages on ordinary scrolling. This ref tracks
  // the last message this effect has already announced, per channel, so a
  // channel switch or the initial backfill load — the latest message is not
  // "new" in either of those cases — doesn't narrate the whole history.
  const lastAnnouncedRef = useRef<{
    channelId: string | null;
    messageId: string | null;
  }>({ channelId: null, messageId: null });
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  useEffect(() => {
    const latest = channel.messages.at(-1);
    if (!activeChannelId || !latest) return;
    /*
      The attribution below needs a *resolved* viewer, and this effect is not
      behind the timeline's identity gate (#2243) — so it can run while
      `GET /v1/users/me` is still in flight. `latest.sender_id === null` is false
      for every row, so the member's own message would be announced under their
      own display name, or as "Someone": the mis-ID bug reaching the one surface
      that cannot be glanced at and re-read.

      What happens to a message that arrives *inside* that window: it is adopted
      as the baseline and never announced. `userId` is a dependency, so the
      resolve does re-run this effect — but the ref is still `{null, null}`,
      because returning here skips the write, so that run takes the
      channel-switch branch below and sets the baseline without narrating it.
      That is the rule the initial load already follows: a message that landed
      while the app was still booting is part of what the member arrived to, not
      an event to hear about. It is a deliberate outcome, not the announcement
      going missing by accident — do not "fix" it by moving the ref write above
      this line, which would restore the wrong attribution and nothing else.

      `liveUserId`, deliberately not the cached-or-live `userId` (#2249), and for
      a second reason on top of attribution. This effect's first run sets the
      *baseline* every later arrival is measured against. Taken off the seeded
      cached tail, that baseline is however stale the cache is — so the backfill
      replacing those rows reads as a burst of new messages and narrates every
      one of them, which is precisely the "part of what the member arrived to,
      not an event to hear about" rule just above, inverted. Waiting for the live
      id keeps the baseline on a window the network has answered for.
    */
    if (!liveUserId) return;
    const latestKey = latest.client_message_id ?? latest.id;
    if (lastAnnouncedRef.current.channelId !== activeChannelId) {
      lastAnnouncedRef.current = {
        channelId: activeChannelId,
        messageId: latestKey,
      };
      return;
    }
    if (lastAnnouncedRef.current.messageId === latestKey) return;
    lastAnnouncedRef.current = {
      channelId: activeChannelId,
      messageId: latestKey,
    };
    if (latest.is_deleted) return;
    // Only a row the timeline draws in full is announced. Naming the sender of
    // a message the block list tombstones would narrate exactly what the block
    // hides, and a held row is not on screen at all (#2313).
    if (classifyMessage(latest, blockState, liveUserId) !== "visible") return;
    // `liveUserId`, matching the guard above and this effect's dependencies —
    // they are equal here anyway (the live value wins in `useChatViewerId`),
    // but reading the other one would put a value outside the dep list into
    // the closure and make the two disagree the moment either moves.
    const author =
      latest.sender_id === liveUserId
        ? "You"
        : (resolveAuthorName(latest, nameFor) ?? "Someone");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- announcing a real-time arrival by comparing against the previous render's last-seen id, not syncing render state
    setLiveAnnouncement(`New message from ${author}`);
  }, [channel.messages, activeChannelId, liveUserId, nameFor, blockState]);

  /*
    From here the frame renders FIRST and every state renders inside it.

    The board's first-paint contract (`1s`) paints "nav, top bar, chapter name,
    channel column chrome, composer shell" at 0ms, and its delete list names
    exactly what used to stop that here: "the `categoriesQuery.isPending` gate
    on the whole shell; the shell-level LoadingState card". Both are gone.

    - **Categories no longer gate anything.** `asArray` already turned an absent
      payload into `[]`, so a pending fetch renders the flat rail and the groups
      land when they land. `1s` asks for precisely that ("Categories regroup only
      below the fold or on next visit"). The old gate bought a rail that never
      reflowed, and made every cold load wait out the fetch, a failing one
      through the query provider's retry backoff (`api-retry.md` § Reads).
    - **A whole-route loading card is the opposite of the contract**: it makes
      the channel column paint last rather than first. Channel rows shimmer in
      their own geometry instead, and the channel column's chrome is up
      immediately either way.

    No gate survives. "No chapter yet" used to be one — see `channelsPaneState`
    below for why it is now a state the frame renders rather than a return that
    replaces it.
  */
  /*
    Keyed off what we HAVE, not off `isError`. TanStack Query keeps the last
    good `data` when a *background refetch* fails, so branching on `isError`
    first would blank a rail the member is actively using — and unmount the
    timeline with it — because one refetch 502'd during an API restart. The
    error state is for having nothing to show. `levelByChannelId` above records
    the same reasoning for the same reason; this is that rule applied to the
    list itself.
  */
  /*
    `no-chapter` from the store field is LAST, and the ordering is the whole
    correctness of this variable. (The `chapterScope === "none"` branch above
    it is the server's own answer, not the store's guess: see the end of this
    comment.)

    The state exists because `/chat` used to server-render a lone 208px "No
    chapter selected" card with no channel column at all — `activeChapterId`
    comes from a persisted zustand store that initializes to `null`, so in the
    server-rendered HTML a member WITH a chapter was indistinguishable from one
    without, and hydration replaced the card with the whole two-column frame.
    That was the largest layout shift on the route and it fired on every cold
    load. `1s` puts "channel column chrome" in the 0ms set and budgets zero CLS
    above the composer; a card that becomes a layout is the opposite of both.

    The first attempt at this put `no-chapter` first, which was wrong in a way
    worth recording. `useChannels()` takes no chapter argument — no
    `chapterId` gate (`useChapterScope` opens it for a listed membership), and `["channels"]` as its whole query key (`packages/hooks/src/use-chat.ts`)
    — and `chapter.guard.ts` resolves a sole membership server-side, so the
    channel list arrives perfectly well while this store field is still null.
    Short-circuiting on the field therefore said "no chapter" over the top of
    real data: the rail and timeline stayed hidden while `activeChannel` (derived
    from `channels`, not from the chapter id) resolved anyway, so the member got
    a live composer under a "Pick an active chapter" card with no timeline — able
    to send into #general, never shown the result, and `markChannelRead` stamping
    their cursor for messages that were never on screen.

    So the list decides. Having channels means ready, whatever the store says;
    "no chapter" is only reached once the query has settled with nothing, where
    it is a terminal explanation rather than a guess about a load still in
    flight. Since #4094 the channel reads wait for a chapter (`useChapterScope`),
    so for a user with no membership the query never settles; there,
    `chapterScope === "none"` is that terminal answer, read from the server's
    empty membership list rather than the store field, which is why it may
    come ahead of `isPending`. That also removes the need to choose a placeholder for it: a cold
    load is `loading` — `isPending` is true on the server and through hydration —
    so the frame and its skeletons are what render at 0ms, which is what the
    contract asked for in the first place.

    Gating any of this on the store's `hasHydrated` was considered and rejected;
    `profile-panel.tsx` records why at length. That flag never becomes true when
    `localStorage` access throws (privacy modes, blocked site data), so it would
    pin a permanent placeholder onto exactly the members for whom "no active
    chapter" is actually true. Nothing here waits on a flag.
  */
  const channelsPaneState =
    channels.length > 0
      ? "ready"
      : chapterScope === "none"
        ? "no-chapter"
        : channelsQuery.isPending
          ? "loading"
          : channelsQuery.isError
            ? "error"
            : !activeChapterId
              ? "no-chapter"
              : "empty";
  // `Esc`, where nothing else takes it (#3824; the history half is above).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (escapeBelongsElsewhere(event.target)) return;
      // From `lg` up there is no list pane to go back to (#5946).
      if (twoColumns) return;
      if (narrowPane === "thread" && channelsPaneState === "ready") {
        backToChannels();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [twoColumns, narrowPane, channelsPaneState, backToChannels]);

  // The list pane's title: the sidebar row's word for the list it shows.
  const railTitle = directView ? SECTION_NAMES.messages : "Channels";
  // The people search (#4668) is there only on a loaded Direct messages list.
  // Unmounting its dialog doesn't call `onOpenChange`, so an open flag left
  // behind (Back to a channel while it was open) is cleared here; otherwise
  // the search would pop open the next time Direct messages shows.
  const dmSearchShown = directView && channelsPaneState === "ready";
  if (dmSearchOpen && !dmSearchShown) setDmSearchOpen(false);
  // New's "New message" (`new-intent.ts`): the Messages page's people search,
  // the one its pencil opens.
  useNewIntent(() => setDmSearchOpen(true), dmSearchShown, newMessageAsked);
  // Direct messages with none to open: the member has never had one, or has
  // hidden every one. The thread column says how to start one instead of
  // drawing a timeline for no conversation.
  //
  // Only once there is nothing left to wait for: the viewer's id (landing
  // waits for it) and a requested conversation the list doesn't hold yet (a
  // link into a DM made moments ago, while the list is refetched).
  const selectionPending =
    selectedChannelId !== null &&
    !channels.some(
      (ch) => ch.id === selectedChannelId || ch.name === selectedChannelId,
    );
  const directNoneOpen =
    directView &&
    channelsPaneState === "ready" &&
    !requestedChannelMissing &&
    !channelLost &&
    !selectionPending &&
    userId !== null &&
    activeChannelId === null;
  // Nothing open on Messages (the open DM was just hidden, or never was):
  // the address names no conversation either, so a reload doesn't bring back
  // a DM the member put away (#6041).
  useEffect(() => {
    if (!addressed || toolBeside || !directNoneOpen) return;
    if (new URL(window.location.href).searchParams.get(CHAT_CHANNEL_PARAM)) {
      replaceAddress({
        [CHAT_CHANNEL_PARAM]: null,
        [CHAT_THREAD_PARAM]: null,
        [CHAT_MESSAGE_PARAM]: null,
      });
    }
  }, [addressed, toolBeside, directNoneOpen]);
  // Nothing to pick at all: the member has never had a DM, or hid every one.
  const directEmpty =
    directNoneOpen && !directChannels.some((ch) => !ch.hidden);
  const timelineReady =
    channelsPaneState === "ready" &&
    !requestedChannelMissing &&
    !channelLost &&
    !directNoneOpen;
  const memberColumnMounted =
    !membersHidden &&
    !toolBeside &&
    (showMemberList || (!activeChannel && channelsPaneState === "loading"));

  /**
   * Whether focus is in `ComposerShell` right now — the one thing the upgrade
   * to `<Composer>` cannot recover for itself.
   *
   * A ref, and spent by whoever reads it. State would have to be cleared after
   * the handoff (otherwise every later remount — `<Composer>` is keyed on
   * channel id and name, #1014 — would inherit the intent and pull the caret
   * back out of whatever the member was doing), and the only place to clear it
   * is an effect, which is `react-hooks/set-state-in-effect`. Spending it on
   * read makes it one-shot by construction: `claimShellFocus` answers `true`
   * exactly once, to the first editor built after the member was typing in the
   * shell.
   */
  const shellFocus = useRef(false);
  const claimShellFocus = useCallback(() => {
    const had = shellFocus.current;
    shellFocus.current = false;
    return had;
  }, []);

  /*
    One list's contents (#5946). `sidebar` is the chapter's channels drawn
    into the sidebar: the list alone, with no title and no control over it
    (Paul, 2026-11-24), its filters on a category heading's own
    control. `pane` is the list as a pane of this panel: the Messages page's
    conversations from `lg` up, and either list below `lg`, where the panel
    is the whole page and the list is one of its two screens.
  */
  const listFilters = (kind: ChatView, heading = false) => (
    <ChannelFilters
      heading={heading}
      filters={sidebarPreferences.filters}
      onChange={sidebarControls.onSetFilters}
    />
  );
  // The sidebar holds the chapter's channels (from `lg` up, while a slot is
  // on screen).
  const sidebarDrawn = isDesktopShell && sidebarSlot !== null;
  const listBody = (kind: ChatView, place: "sidebar" | "pane") => {
    const direct = kind === "direct";
    /*
      What's on right now (#5777, where the phone puts it on Chat home and
      Discord shows a live voice channel) and the officer setup checklist
      (where Discord puts its server guide; nothing for anyone with nothing
      to set up). In a pane they lead the list. In the sidebar they follow
      it: nothing sits over the channel list there (Paul, 2026-11-24), and
      the rows it keeps at 1024x768 are the list's (#5946).
    */
    const cards =
      channelsPaneState === "ready" ? (
        <div
          className={cn(
            place === "sidebar" ? "mt-3" : "mb-2",
            "space-y-2 empty:hidden",
          )}
        >
          {/* Once on screen: from `lg` up the sidebar's channels carry it,
              so the Messages pane beside them draws no second. */}
          {!direct || !sidebarDrawn ? <NowCard /> : null}
          {!direct ? <SetupChecklistSection /> : null}
        </div>
      ) : null;
    return (
      <>
        {place === "pane" ? (
          /*
          48px, matching the sidebar's head and the channel header beside it,
          so the headers line up across the whole route (`3a` geometry). The
          "N channels" count that used to sit under the title is deleted
          (`1t`) - it restated the length of a list already on screen.
        */
          <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-3">
            <h2 className="text-sm font-semibold text-foreground">
              {direct ? SECTION_NAMES.messages : "Channels"}
            </h2>
            <div className="ml-auto flex items-center gap-1">
              {direct && channelsPaneState === "ready" ? (
                // New message (#3774), where the phone's Messages screen,
                // iMessage and Instagram keep it. It opens the people search
                // (#4668), as their pencil opens a "To:" search, rather than
                // the Directory.
                <Button
                  variant="ghost"
                  size="icon"
                  className={compactControlClassName}
                  aria-label="New message"
                  title="New message"
                  onClick={() => setDmSearchOpen(true)}
                >
                  <SquarePen className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : null}
              {listFilters(kind)}
            </div>
          </header>
        ) : null}
        {direct && dmSearchShown ? (
          // Where Discord keeps "Find or start a conversation" (#4668).
          <div className="shrink-0 px-2 pt-2">
            <DmSearch
              open={dmSearchOpen}
              onOpenChange={setDmSearchOpen}
              // What a click on the conversation's row does, minus the hidden
              // reopen: the search lists no hidden DM, and a member pick has
              // already reopened one through `POST /v1/channels/dm`.
              onOpenChannel={(channelId) => {
                setSelectedChannelId(channelId);
                openThreadPane();
                setUnreachableTarget(null);
              }}
            />
          </div>
        ) : null}
        {/*
        The gutter is on an inner wrapper, not the scroller: a scroller's own
        padding sits outside the box a sticky child pins to, so a pinned
        category heading would stop 8px short of the top and rows would scroll
        through that band, half-cut under the title row (#4051).
      */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="p-2">
            {/*
              Only `loading` shimmers, and `no-chapter` deliberately does not.

              `loading` is now the state a cold load actually renders — see
              `channelsPaneState` above — so this is the placeholder that carries
              the contract's "channel column chrome" clause, and it resolves the
              moment the list arrives. `no-chapter` is terminal by construction:
              the query has already settled with nothing, so a placeholder there
              would have no exit and would shimmer for as long as the tab stayed
              open. That is the same defect `profile-panel.tsx` rejects
              `hasHydrated` for, reached from the other side.
            */}
            {channelsPaneState === "loading" ? <ChannelListSkeleton /> : null}
            {place === "pane" ? cards : null}
            {channelsPaneState === "ready" && direct && !latestSettled ? (
              <ChannelListSkeleton />
            ) : channelsPaneState === "ready" ? (
              <ChannelList
                kind={kind}
                latestAt={direct ? directLatest?.at : undefined}
                previews={direct ? directLatest?.previews : undefined}
                rowMeta={direct ? directLatest?.meta : undefined}
                viewerId={userId}
                memberNames={memberNames}
                avatarTintFor={avatarTintFor}
                channels={direct ? directChannels : plainChannels}
                categories={categories}
                unreadByChannelId={unreadByChannelId}
                threads={railThreads}
                // No row is lit while the conversation is out of sight: the
                // lit row says what is on screen.
                activeChannelId={shown ? activeChannelId : null}
                onHide={hideFromRail}
                rowActions={rowActions}
                sidebar={sidebarControls}
                // In the sidebar nothing sits over the list, so its filters
                // open from a heading (`ChannelList`).
                headingControl={
                  place === "sidebar" ? listFilters(kind, true) : undefined
                }
                // The chapter's order is for channels: a DM is never placed in
                // it, and the empty categories an officer drags onto would sit
                // in a list of conversations (#3774). Channels are always in
                // that order (#5947), so their rows always drag.
                reorder={direct ? undefined : railReorder}
                onCreateChannel={
                  canCreateChannels && !direct
                    ? (categoryId) => setCreateChannelIn(categoryId)
                    : undefined
                }
                onPick={(ch) => {
                  if (ch.hidden) {
                    const memberId = otherMemberId(ch, userId);
                    if (memberId) reopenDm.mutate({ member_id: memberId });
                  }
                  setSelectedChannelId(ch.id);
                  // Below `lg` the list and the thread are never both on screen,
                  // so picking has to navigate. Inert at `lg` and up.
                  openThreadPane();
                  // Deliberately leaves any pending jump target alone - it is
                  // gated on its own channel and will resolve if the member
                  // returns. Only the notice is channel-scoped for display.
                  setUnreachableTarget(null);
                  // The shell puts the conversation on screen, and the rail's
                  // Channels popover closes behind the pick.
                  onPick?.(kind, ch.id);
                  notifyPicked();
                }}
              />
            ) : null}
            {place === "sidebar" ? cards : null}
          </div>
        </div>
      </>
    );
  };
  /*
    Where each list is drawn. From `lg` up the chapter's channels go to the
    sidebar's slot whenever one is on screen (the column, or the rail's
    popover while open) and the Messages page keeps its conversations in a
    pane of its own. Below `lg` there is no sidebar: the page's own list is
    the pane. So the two lists can both be on screen, but never the same
    list twice, and nothing is subscribed twice.
  */
  const sidebarList =
    sidebarDrawn && sidebarSlot
      ? createPortal(
          <div
            {...{ [CHANNEL_LIST_BODY_ATTRIBUTE]: "" }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {listBody("channels", "sidebar")}
          </div>,
          sidebarSlot,
        )
      : null;
  const paneList =
    !isDesktopShell || (directView && !toolBeside)
      ? listBody(view, "pane")
      : null;

  // The members column is on screen: a wide window, not hidden, and no
  // thread beside the chat in its place.
  const membersBeside = isWideChat && !membersHidden && !threadBeside;
  const allThreads = {
    unread: unreadThreadCount(memberThreadsQuery.data ?? []),
    channelNameFor: threadChannelLabel,
    nameFor,
    viewerId: userId,
    onOpenThread: openThreadInChannel,
  };
  // The open thread (#3785), drawn over the chat column or beside it.
  const threadPanel =
    activeChannel && threadRootId ? (
      <MentionChipTargetsContext.Provider value={mentionChipTargets}>
        <ThreadPanel
          key={threadRootId}
          className={
            threadBeside
              ? "w-96 shrink-0 border-l border-border"
              : "absolute inset-0 z-10"
          }
          beside={threadBeside}
          onClosePanel={onClose}
          channelId={activeChannel.id}
          channelName={activeChannel.name ?? null}
          rootId={threadRootId}
          viewerId={userId}
          nameFor={nameFor}
          rosterLoading={rosterLoading}
          typistLabelFor={typistLabelFor}
          avatarFor={avatarFor}
          roleColorFor={roleColorFor}
          blockState={blockState}
          heldRoot={heldThreadRoot}
          writes={threadWrites}
          onUnblock={handleUnblock}
          onReloadMasked={handleReloadMasked}
          maskedRefresh={maskedRefresh}
          bookmarkedMessageIds={bookmarkedMessageIds}
          onToggleBookmark={handleToggleBookmark}
          onRemind={handleRemind}
          canManageChannel={canManageChannel}
          onReport={handleReport}
          onBlock={handleBlock}
          onTimeOut={timeOutHere ? handleTimeOut : undefined}
          mute={muteAction}
          timeoutNotice={timeoutNotice}
          onForward={handleForward}
          onOpenProfile={openProfile}
          isMember={isMember}
          canReply={channelAllowsThreadReplies(activeChannel)}
          // An edit authorizes as a post (#2775), the timeline's gate.
          canPost={activeChannel.can_post !== false}
          onClose={closeThread}
          onCatchUp={canCatchUpHere ? startThreadCatchUp : undefined}
          catchUpBlock={catchUp.openKind === "thread" ? catchUp.element : null}
          jumpTo={threadJump}
          askRefusal={replyAskRefusalFor}
          // A reply scheduled into this thread (#5005): the API checks it as
          // a thread reply, so it follows `canReply`, not `can_post`.
          onSchedule={
            channelAllowsThreadReplies(activeChannel)
              ? async (content, at, mentionPicks) => {
                  await scheduleMessage.mutateAsync({
                    channelId: activeChannel.id,
                    content,
                    sendAt: at,
                    mentionPicks,
                    threadRootId,
                  });
                }
              : undefined
          }
        />
      </MentionChipTargetsContext.Provider>
    ) : null;

  // The editor's new event, linked to the Find a time card whose Schedule
  // opened it. `scheduleFindTime` toasts its own refusal; the event stands
  // either way.
  const scheduling = eventEditor?.findTime;
  const scheduleFromEditor =
    eventEditor && scheduling
      ? (eventId: string) =>
          channel.scheduleFindTime({
            channelId: eventEditor.channelId,
            threadRootId: scheduling.threadRootId,
            messageId: scheduling.messageId,
            optionId: scheduling.optionId,
            eventId,
          })
      : undefined;

  const shell = (
    /*
      Flush columns, 100vh, independent scroll (`1b` — the board counts the app
      nav as the third; chat owns the other two). The dashboard shell hosts
      chat as a panel of its own (`dashboard-shell.tsx`, #3779), with no inset,
      and `h-full` here is that panel's fixed frame rather than a document
      that grows.

      The panes no longer carry `rounded-xl` card chrome, `gap-4` between them,
      or `md:sticky` rail positioning. They are flush columns divided by
      hairlines, and each owns its own scroll because the page has none.
    */
    <div
      // A form or a profile opened from chat docks over this column
      // (`Panel`'s `docked="here"`) rather than sliding over the window.
      data-panel-host=""
      data-chat-column=""
      className="relative flex h-full min-h-0"
    >
      {/*
        The shell's skip link lands the keyboard user at the top of the chat
        panel, which holds the channel list this link exists to skip past.
        Every visit needs re-skipping, so it earns its own target. Only offered
        when there is a timeline to land on.
      */}
      {timelineReady ? (
        <a href="#chat-timeline" className={SKIP_LINK_CLASSES}>
          Skip to messages
        </a>
      ) : null}
      {/*
        Decoupled from `#chat-timeline` below on purpose - see that div's own
        comment. This is the only thing that announces a genuinely new
        message; it never mounts inside the virtualized timeline.
      */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>
      {/*
        The cold load, announced once.

        The deleted whole-route `LoadingState` carried `role="status"`,
        `aria-busy` and a visible caption, so a screen-reader user was told the
        channels were loading; `ChannelListSkeleton` is `aria-hidden` (eight
        anonymous rectangles are no use to anyone), so the window would
        otherwise be silent.

        Two things this is deliberately NOT. It is not `role="status"` on the
        list's own container: that role implies `aria-atomic`, so every unread
        badge `useChannelUnreadCounts` repaints would re-read the entire channel
        list aloud — the same defect `#chat-timeline`'s `aria-live="off"` exists
        to prevent, one column over. And it is not inside the channels column,
        which `narrowPane` hides below `lg` — the announcement has to survive the
        viewport where the skeleton itself is off-screen.
      */}
      <div role="status" aria-live="polite" className="sr-only">
        {channelsPaneState === "loading" ? "Loading channels" : ""}
      </div>
      {sidebarList}
      {/*
        The list pane: full height, its own scroll, on `--surface-1`, the
        step the sidebar takes. Below `lg` it is one of the panel's two
        screens (`narrowPane`). From `lg` up it is the Messages page's
        conversations, 240px beside the open one; the chapter's channels are
        in the sidebar instead, and beside a tool page the panel is the
        conversation alone (#5946), so then it is not drawn. Hidden by CSS as
        well, so the server's render never flashes a second channel column.
      */}
      <section
        aria-label={railTitle}
        className={cn(
          "flex min-h-0 w-full flex-col border-r border-border bg-surface-1",
          directView && !toolBeside ? "lg:w-60 lg:shrink-0" : "lg:hidden",
          narrowPane === "thread" && oneOnly,
        )}
      >
        {paneList}
      </section>

      {/*
        The thread column is the app floor (s05); the cards posted into it are
        the step above it, and a hovered message row lifts to `--surface-1`.
        No border of its own: the channels column's right hairline is the only
        division, and the composer pins to the bottom of this column, which is
        the bottom of the viewport.
      */}
      <section
        ref={chatColumnRef}
        className={cn(
          // `isolate` + `relative`: the chat background (#3973) sits at
          // `-z-10` inside this column, and only this column (#3779).
          "relative isolate flex min-w-0 flex-1 flex-col bg-background",
          narrowPane === "channels" && oneOnly,
        )}
      >
        <ChatBackground channelId={activeChannel?.id ?? null} />
        {/* Files dropped anywhere on this column attach to the composer (#4143). */}
        <ChatDropTarget
          containerRef={chatColumnRef}
          attachRef={dropAttachRef}
          label={
            activeChannel?.type === "DM" || activeChannel?.type === "GROUP_DM"
              ? activeChannelName
              : `#${activeChannelName}`
          }
          // A thread covering the column takes no files: its replies have
          // none. Beside the chat, the channel's composer is still there.
          disabled={!!threadRootId && !threadBeside}
        />
        {/*
          48px, one row (`1b` pin 11). The name, its description and the one
          overflow control share the row; anything that cannot fit in 48px and
          is not chrome moved below it. Four popover triggers used to live here
          and are now behind `ChannelMenu`'s single `⋯`.
        */}
        <header
          ref={channelHeaderRef}
          className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4"
        >
          {/*
            Below `lg` this is the only way back to the list, because the list
            is not on screen. Hidden at `lg`, where both columns are.
          */}
          {/*
            Only when there is a list to go back to. With no channels, or a
            channel list that failed to load, the channels column renders its
            header over an empty scroll area — and since the only control that
            comes back is a channel row, Back would strand the member on a blank
            pane with the Retry button out of reach in the column they left.
          */}
          {channelsPaneState === "ready" ? (
            <Button
              variant="ghost"
              size="icon"
              // 40px, never the 32px compact control (#3824): it is the one
              // way back below `lg`, so it gets a real target.
              className={cn("-ml-2 h-10 w-10 shrink-0", oneAtATimeOnly)}
              onClick={backToChannels}
              aria-label="Back to channels"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
          ) : null}
          <ChannelHeaderTitle
            channel={activeChannel}
            name={activeChannelName}
            description={activeChannelDescription}
            placeholder={directView ? "Pick a conversation" : undefined}
            settingsHref={
              activeChannel &&
              canManageChannel &&
              isSettingsChannel(activeChannel)
                ? channelSettingsPath(activeChannel.id)
                : null
            }
          />
          <div className="flex shrink-0 items-center gap-2">
            {showMemberList ? (
              <Popover
                open={membersSheetOpen}
                onOpenChange={setMembersSheetOpen}
              >
                <PopoverAnchor asChild>
                  <Button
                    ref={membersButtonRef}
                    variant="ghost"
                    size="icon"
                    className={compactControlClassName}
                    onClick={
                      threadBeside
                        ? showMembersOverThread
                        : membersSheetOpen
                          ? () => setMembersSheetOpen(false)
                          : toggleMembers
                    }
                    aria-label={membersBeside ? "Hide members" : "Show members"}
                    aria-pressed={isWideChat ? membersBeside : undefined}
                    aria-haspopup={isWideChat ? undefined : "dialog"}
                    aria-expanded={isWideChat ? undefined : membersSheetOpen}
                  >
                    <MembersGlyph className="h-5 w-5" active={membersBeside} />
                  </Button>
                </PopoverAnchor>
                {/*
                  The list under its button (#4593: a quick list opens under
                  its button, as the notification list does; components.md §
                  Chat member list): the column's own list, search and all,
                  capped to the room below the button. A popout opened from a
                  row, and the profile behind its View profile, stack over it
                  and close back to it (#3798), so the list ignores the clicks
                  and focus they take.
                */}
                <PopoverContent
                  align="end"
                  aria-label="Members"
                  className="flex max-h-[min(32rem,var(--radix-popover-content-available-height))] w-72 flex-col p-0"
                  collisionPadding={16}
                  // Radix calls this for a press or a focus move outside.
                  onInteractOutside={(event) => {
                    // The button closes the list itself; dismissing here on
                    // its pointerdown would let its click open it again.
                    const onButton = membersButtonRef.current?.contains(
                      event.target as Node,
                    );
                    if (stackedOverMembersRef.current || onButton) {
                      event.preventDefault();
                    }
                  }}
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    const active = document.activeElement;
                    const content = event.currentTarget as HTMLElement | null;
                    if (
                      !active ||
                      active === document.body ||
                      !!content?.contains(active)
                    ) {
                      membersButtonRef.current?.focus();
                    }
                  }}
                >
                  {activeChannel ? (
                    <ChannelMemberList
                      channelId={activeChannel.id}
                      onOpenProfile={openProfileFromList}
                    />
                  ) : null}
                </PopoverContent>
              </Popover>
            ) : null}
            {narrowHeader ? null : <AllThreadsPopover {...allThreads} />}
            <ChannelMenu
              threads={narrowHeader ? allThreads : undefined}
              activeChannelId={activeChannelId}
              messages={shownMessages}
              hiddenPins={hiddenPins}
              nameFor={nameFor}
              channelNameFor={channelNameFor}
              searchChannels={searchChannels}
              searchMembers={searchMembers}
              onJumpToMessage={jumpToMessage}
              onJumpToSearchHit={jumpToSearchHit}
              onJumpToBookmark={jumpToBookmark}
              bookmarks={bookmarks}
              bookmarksLoading={bookmarksQuery.isLoading}
              bookmarksError={bookmarksQuery.isError}
              onRemoveBookmark={(messageId) =>
                unbookmarkMessage.mutate(messageId)
              }
              notificationLevel={activeChannelLevel}
              notificationLevelSource={
                activeChannelId === null
                  ? undefined
                  : levelSourceByChannelId.get(activeChannelId)
              }
              notificationSaving={setNotificationLevel.isPending}
              onChangeNotificationLevel={(level) => {
                if (!activeChannel) return;
                setNotificationLevel.mutate({
                  channelId: activeChannel.id,
                  level,
                });
              }}
              displayLock={
                activeChannel &&
                canSetChannelDisplayLock(
                  activeChannel,
                  userId,
                  permissionsPayload?.permissions,
                )
                  ? {
                      saving: setDisplayLock.isPending,
                      onChange: (locked) => {
                        const channelId = activeChannel.id;
                        setDisplayLock.mutate(
                          { id: channelId, locked },
                          {
                            onSuccess: () =>
                              setChannelLocked(channelId, locked),
                            onError: () =>
                              toast({
                                title: "Couldn't change Always formal",
                                description: "Try again in a moment.",
                                variant: "destructive",
                              }),
                          },
                        );
                      },
                    }
                  : undefined
              }
              background={
                activeChannel &&
                canSetChannelBackground(
                  activeChannel,
                  permissionsPayload?.permissions,
                )
                  ? {
                      value:
                        channelBackground.data?.source === "channel"
                          ? channelBackground.data.background
                          : null,
                      // The season applied, as the thread draws it (#6149).
                      inheritPreview: seasonalChapterDefault(
                        chapterBackground.data,
                        new Date(),
                      ),
                      letters: chapterLetters,
                      saving: setChannelBackground.isPending,
                      error: setChannelBackground.error
                        ? chatBackgroundErrorCopy(setChannelBackground.error)
                        : null,
                      onPick: (pick) =>
                        setChannelBackground.mutate({
                          channelId: activeChannel.id,
                          background: pick.background,
                          photo: pick.photo
                            ? {
                                body: pick.photo,
                                filename: pick.photo.name,
                                contentType: pick.contentType,
                              }
                            : undefined,
                        }),
                    }
                  : undefined
              }
              catchUp={
                canCatchUpHere ? { onStart: startChannelCatchUp } : undefined
              }
              pinToTop={
                activeChannel && !activeChannel.hidden
                  ? {
                      pinned: sidebarPreferences.pinnedIds.has(
                        activeChannel.id,
                      ),
                      onToggle: () =>
                        sidebarControls.onSetPinned(
                          activeChannel,
                          !sidebarPreferences.pinnedIds.has(activeChannel.id),
                        ),
                    }
                  : undefined
              }
              hideConversation={
                activeChannel && canHideConversation(activeChannel)
                  ? {
                      name: activeChannelName,
                      onHide: () => hideConversation(activeChannel.id),
                    }
                  : undefined
              }
            />
            {onClose ? (
              <PanelCloseButton label="Close chat" onClick={onClose} />
            ) : null}
          </div>
        </header>
        {/*
          Status strip, directly under the 48px header rather than inside it.

          Both `role="alert"` lines are here rather than inside the menu for the
          reason they were never inside their own popovers: a popover unmounts
          its content when dismissed, so an alert in there is only seen by a
          member who happens to reopen it. Behind `⋯` that is now strictly
          worse, since the control itself is out of sight too.

          The unreachable-target container is ALWAYS mounted and carries the
          live region; only its contents swap. A live region inserted into the
          DOM at the same instant it gains content is not announced by most
          screen readers - which would have left AT users with exactly the
          silent no-op this notice exists to replace, just relocated.
        */}
        <div className="shrink-0 empty:hidden">
          {activeChannel && failedChannelId === activeChannel.id ? (
            // Scoped to the channel the failed write was actually for: the
            // mutation is shared by the whole shell, so its bare `isError`
            // would assert a failure on channels nobody touched.
            <p
              role="alert"
              className="border-b border-border px-4 py-1.5 text-caption text-destructive"
            >
              Notification level not saved
            </p>
          ) : null}
          {bookmarkWriteFailed ? (
            <p
              role="alert"
              className="border-b border-border px-4 py-1.5 text-caption text-destructive"
            >
              {/* Covers both directions: the same alert fires for a failed
                  save and a failed removal, and "not saved" would be wrong
                  copy for the second. */}
              Bookmark not updated
            </p>
          ) : null}
          <div aria-live="polite" role="status">
            {showUnreachableNotice || showSeekingNotice ? (
              // Dismissible because it reports a past action, not a standing
              // condition of the channel.
              <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-1.5">
                <p className="text-caption text-muted-foreground">
                  {pendingTargetHeld
                    ? JUMP_HELD_COPY
                    : showUnreachableNotice && unreachableTarget
                      ? UNREACHABLE_COPY[unreachableTarget.reason]
                      : JUMP_SEEKING_COPY}
                </p>
                <IconButton
                  label="Dismiss"
                  onClick={() => {
                    // Abandons the target, not just the notice. Clearing only
                    // the message would leave it pending, so the effect would
                    // re-raise this the moment any new message arrived - a
                    // dismiss that visibly un-dismisses itself.
                    setUnreachableTarget(null);
                    setSeekingMessageId(null);
                    setPendingMessageId(null);
                    setPendingJumpChannelId(null);
                  }}
                >
                  <X />
                </IconButton>
              </div>
            ) : null}
          </div>
        </div>
        {/*
          Between the channel header and the timeline: "a dismissible inline
          nudge in chat" (`spec/product/modules.md` § Ops-setup nudges) without
          being *inside* the virtualized log, which would make it a row
          `react-virtuoso` can unmount. Renders `null` for everyone but an
          officer of a chapter with a nudge-eligible module switched off, so it
          costs the common case one early return.
        */}
        <OpsSetupNudge />
        {/*
          A new member's welcome card (#5627), over the chapter's default
          channel only, where they land: never every channel they open.
        */}
        <WelcomeCard
          inDefaultChannel={
            !!activeChannelId &&
            !directView &&
            activeChannelId === defaultChannelId
          }
        />
        {/*
          The four states that used to replace the whole route now render inside
          this column, so the channels column beside them stays usable: a member
          who cannot load #general can still see and pick another channel. FITFO
          copy, per `3b`: the status line is the title and stays under six words,
          with a short second line and one action.

          `no-chapter` joined them in #2145 and is the one that fires on the
          happy path — see `channelsPaneState` above.
        */}
        {channelsPaneState === "no-chapter" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {/*
              Phrased as an instruction, not as a claim about the account, and
              `profile-panel.tsx` owns the reasoning: this copy is on screen both
              before the store rehydrates and when the member really has no
              chapter, so "Pick an active chapter" is true in both where "you
              have no chapter" would be a confident falsehood in one.
            */}
            <InlineNote>
              Pick an active chapter to load its channels.
            </InlineNote>
          </div>
        ) : null}
        {channelsPaneState === "error" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {/*
              A refusal by role is not a load failure (2026-11-07: testers
              invited as a Discord-imported role with only a channel
              permission). The words are shared with mobile Chat home.
            */}
            <ErrorState
              title={
                isRoleRefusal(channelsQuery.error)
                  ? CHANNELS_ROLE_REFUSAL_TITLE
                  : "Couldn't load channels"
              }
              description={
                isRoleRefusal(channelsQuery.error)
                  ? channelsRoleRefusalBody(null)
                  : describeLoadFailure(channelsQuery.error)
              }
              onRetry={() => void channelsQuery.refetch()}
            />
          </div>
        ) : null}
        {channelsPaneState === "empty" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <InlineNote>No channels yet. Ask an admin to add one.</InlineNote>
          </div>
        ) : null}
        {channelsPaneState === "ready" && requestedChannelMissing ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <InlineNote>
              {"That link points to a channel you can't reach. "}
              <InlineNoteAction
                onClick={() => {
                  setChannelTargetDismissed(true);
                  // The landing takes its place, and the address sync writes
                  // it (#6041).
                  setSelectedChannelId(null);
                  // Below `lg` the list is a separate pane, so a control named
                  // "Browse channels" has to actually show it. Dismissing alone
                  // resolved the #general fallback and painted a timeline, which
                  // is a different channel rather than a list.
                  setNarrowPane("channels");
                }}
              >
                Browse channels
              </InlineNoteAction>
            </InlineNote>
          </div>
        ) : null}
        {channelsPaneState === "ready" &&
        channelLost &&
        !requestedChannelMissing ? (
          <div
            className="min-h-0 flex-1 overflow-y-auto p-4"
            data-testid="chat-channel-unavailable"
          >
            <InlineNote>
              {`${CHANNEL_UNAVAILABLE_TITLE}. ${CHANNEL_UNAVAILABLE_BODY} `}
              <InlineNoteAction
                onClick={() => {
                  setLostChannel(null);
                  // As the link-target line's: below `lg` the list is its
                  // own pane, so Browse channels has to show it.
                  setNarrowPane("channels");
                }}
              >
                Browse channels
              </InlineNoteAction>
            </InlineNote>
          </div>
        ) : null}
        {directNoneOpen ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {directEmpty ? (
              // The way in is the people search (#4668), as the pencil's is.
              <InlineNote>
                {"No direct messages yet. "}
                <InlineNoteAction onClick={() => setDmSearchOpen(true)}>
                  Find someone to message
                </InlineNoteAction>
              </InlineNote>
            ) : (
              <InlineNote>
                {toolBeside ? null : (
                  <span className="max-lg:hidden">
                    Choose one from the list to open it.
                  </span>
                )}
                {/* Below `lg`, and beside a tool, the list is its own screen. */}
                <InlineNoteAction
                  className={oneAtATimeOnly}
                  onClick={() => setNarrowPane("channels")}
                >
                  Show your direct messages
                </InlineNoteAction>
              </InlineNote>
            )}
          </div>
        ) : null}
        {channelsPaneState === "loading" ? (
          /*
            Reserved geometry, not a card: `1s` wants the shell and the composer
            shell up while the tail fills in, and a bordered loading panel here
            would be one more thing to swap out on arrival.

            It draws the same skeleton `MessageTimeline` draws one state later,
            and sharing it is the point rather than a convenience. A cold load
            crosses both branches — channels pending here, then messages pending
            there — and while this was a blank `<div>` the crossing was itself a
            shift: an empty column became ten rows of placeholder became ten rows
            of text. Now only the last of those three is a change.
          */
          <>
            <div className="min-h-0 flex-1">
              {/*
                Bare, unlike `MessageTimeline`'s use of the same skeleton, which
                pairs it with a "Loading messages" region. Here the channel list
                is what is loading, and the announcer above already says so —
                adding a second region would read one event twice.
              */}
              <MessageTimelineSkeleton channelId={activeChannelId} />
            </div>
            {/*
              The composer, before there is a channel to send to.

              It holds the box open — without it the bottom-aligned skeleton
              above sits flush against the viewport and every row jumps when
              `<Composer>` mounts — and since #2176 it also takes focus and
              takes text, which is the clause `1s` budgets at 400ms and the only
              one #2145 could not close. `ComposerShell` owns both the geometry
              and why.

              Only in this branch. The other terminal states (`error`, `empty`,
              `no-chapter`, and a requested channel that matched nothing) are not
              waiting for anything: a composer there would be a control with
              nowhere to send, which the release gate calls a dead end.
            */}
            <ComposerShell
              // Straight into the channel's draft, with no channel yet. That is
              // not a trick: `useChannelDraft` stores what it is given either
              // way and only *masks* `draft` while `channelId` is `null`, so the
              // text is already there to be read on the render that mounts
              // `<Composer>`. The ordering that makes that safe — and the two
              // texts it has to settle when Dexie answers late — is in
              // `lib/chat/use-channel-draft.ts`.
              onTextChange={channel.setDraft}
              onFocusChange={(focused) => {
                shellFocus.current = focused;
              }}
            />
          </>
        ) : null}
        {timelineReady ? (
          <>
            {/*
          Above the timeline rather than inside it: the timeline virtualizes,
          and this is the one line that says rows are being held off it while
          the block list cannot vouch for them (#2313).
        */}
            <BlockListNotice
              status={blockList.status}
              heldCount={thread.heldCount}
              onRetry={blockList.retry}
              isRetrying={blockList.isRetrying}
              isPaused={blockList.isPaused}
            />
            <ImportantStrip
              total={important.total}
              next={nextImportant}
              nextSender={
                nextImportant ? resolveAuthorName(nextImportant, nameFor) : null
              }
              onJump={jumpToImportant}
              onDismiss={important.dismiss}
            />
            <CatchUpOffer
              line={catchUpOfferLine}
              onStart={() => {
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
            {/* The summary itself, in the channel above its messages. */}
            {catchUp.openKind === "channel" ? catchUp.element : null}
            {/*
          `role="log"` alone still carries an ARIA-spec *implicit* default of
          `aria-live="polite"` / `aria-relevant="additions text"` — so making
          this genuinely non-live takes an explicit `aria-live="off"`, not
          just omitting the attribute. It has to be non-live at all, because
          `MessageTimeline` virtualizes (`react-virtuoso`): scrolling back
          through history unmounts and remounts old rows exactly like a new
          message arriving, so a live region here would re-announce
          already-read messages on ordinary scrolling. `liveAnnouncement`
          below is the decoupled, non-virtualized replacement — it updates
          only when a genuinely new message lands, never on scroll.
        */}
            <div
              id="chat-timeline"
              tabIndex={-1}
              role="log"
              aria-live="off"
              aria-label="Chat timeline"
              // `FOCUS_RING`, not `FOCUS_RING_ALWAYS`: this container is a large
              // panel most of whose area is an ordinary mouse-click target (blank
              // space below the last message), not a control reached only
              // programmatically — `FOCUS_RING_ALWAYS`'s plain `focus:` would
              // leave the ring painted after a routine click into that space.
              // `focus-visible:` still shows it for the skip link's keyboard-
              // driven jump, which is the case this needs to stay visible for.
              className={cn(
                "min-h-0 flex-1 overflow-hidden rounded-md",
                FOCUS_RING,
              )}
            >
              <MentionChipTargetsContext.Provider value={mentionChipTargets}>
                <MessageTimeline
                  ref={timeline}
                  channelId={activeChannel?.id}
                  nameFor={nameFor}
                  rosterLoading={rosterLoading}
                  roleColorFor={roleColorFor}
                  avatarFor={avatarFor}
                  messages={channel.messages}
                  askTurns={askTurns}
                  newMessages={newMessages}
                  onMarkRead={markActiveChannelRead}
                  threadUnread={threadUnread}
                  blockList={{ blockState, thread }}
                  onUnblock={handleUnblock}
                  onReloadMasked={handleReloadMasked}
                  maskedRefresh={maskedRefresh}
                  viewerId={userId}
                  isLoading={channel.isLoading}
                  loadError={channel.loadError}
                  hasOlder={channel.hasOlder}
                  isLoadingOlder={channel.isLoadingOlder}
                  olderError={channel.olderError}
                  onLoadOlder={loadOlderHistory}
                  channelStart={channelStartNode}
                  // Only while the jump is still working. Once it has settled on a
                  // notice the target stays pending (so a late arrival still lands),
                  // but holding follow through that would stop new messages
                  // scrolling into view until the member dismissed it.
                  holdFollow={
                    pendingMessageId !== null &&
                    (pendingJumpChannelId === null ||
                      pendingJumpChannelId === activeChannelId) &&
                    !showUnreachableNotice
                  }
                  onReact={channel.react}
                  onUnreact={channel.unreact}
                  onReply={canReplyHere ? startReply : undefined}
                  onOpenThread={canThreadHere ? openThreadFor : undefined}
                  onVisibleMessagesChange={important.reportVisible}
                  // The quote above a reply scrolls to the message it quotes. It used
                  // to open `ThreadPanel` in the Details rail; #2142 deleted both, and
                  // this is the same machinery pins and saved messages already use.
                  onJumpToParent={(message) => jumpToMessage(message.id)}
                  onRetry={channel.retry}
                  onDiscard={channel.discard}
                  // Heavy-command rows bypass the outbox, so `channel.retry` above
                  // cannot reach them. This replays the original request under its
                  // original idempotency key and toasts the outcome through the same
                  // three-way channel a first dispatch uses (#1733).
                  onRetryUnconfirmed={async (replay) => {
                    // Every path here must end in a toast. The first dispatch gets
                    // that guarantee from `runDispatch` in the composer (which also
                    // tags Sentry); this control sits in the timeline and had
                    // neither, so a throw produced a blinking spinner, no message,
                    // and no telemetry — and an officer who concludes Retry is broken
                    // re-types the command, mints a fresh key and double-grants.
                    try {
                      const result = await channel.retryUnconfirmed(replay);
                      notifyDispatchOutcome(
                        toast,
                        `/${replay.command}`,
                        result,
                      );
                    } catch (error) {
                      Sentry.captureException(error, {
                        tags: { slash_command: `${replay.command}_retry` },
                      });
                      // Non-destructive on purpose: the retry failing says nothing
                      // about whether the original attempt committed, and a red
                      // "failed" is what invites the re-type.
                      toast({
                        title: "Couldn't retry that command",
                        description:
                          "The retry didn't go through. Check the points ledger before running the command again. A second run would record the points twice.",
                      });
                    }
                  }}
                  onAct={(messageId, actionType, payload) =>
                    void channel.act(messageId, actionType, payload)
                  }
                  // An edit authorizes as a post (`spec/behavior/chat/README.md`
                  // § Channels → Channel-access enforcement), so a member who can't
                  // post here, such as one left off a who-can-post list, isn't
                  // offered one (#2775).
                  onEdit={
                    activeChannel?.can_post !== false
                      ? (messageId, content, mentionPicks) =>
                          channel.edit(messageId, content, null, mentionPicks)
                      : undefined
                  }
                  onDelete={handleDeleteMessage}
                  onRemoveLinkPreview={(message) =>
                    // The action toasts a refusal itself; nothing to add here.
                    void channel.removePreview(message.id).catch(() => {})
                  }
                  onClosePoll={handleClosePoll}
                  onCloseCard={handleTimelineCloseCard}
                  onFlag={(messageId, flag) =>
                    // The action toasts a refusal itself; nothing to add here.
                    void channel.flag(messageId, flag).catch(() => {})
                  }
                  bookmarkedMessageIds={bookmarkedMessageIds}
                  onToggleBookmark={handleToggleBookmark}
                  onRemind={handleRemind}
                  canManageChannel={canManageChannel}
                  inAuditLog={activeChannel?.is_audit_log === true}
                  onReport={handleReport}
                  onBlock={handleBlock}
                  onTimeOut={timeOutHere ? handleTimeOut : undefined}
                  mute={muteAction}
                  onForward={handleForward}
                  onOpenProfile={openProfile}
                  isMember={isMember}
                />
              </MentionChipTargetsContext.Provider>
            </div>
            <TypingLine label={typingLine} />
          </>
        ) : null}
        {/* Wherever the member can read: a message that failed because they
            lost posting here is exactly the one they need to see and delete. */}
        {activeChannel ? (
          // The chapter's names, so an edit opens a two-word mention as one
          // chip (#6532), as the thread's bar inside the panel does.
          <MentionChipTargetsContext.Provider value={mentionChipTargets}>
            <ScheduledMessagesBar channelId={activeChannel.id} />
          </MentionChipTargetsContext.Provider>
        ) : null}
        {activeChannel ? (
          <Composer
            // Remounts the editor whenever the channel *or its resolved
            // display name* changes, so a baked-in-at-creation extension
            // (the Tiptap `Placeholder`) is rebuilt from the current name
            // rather than freezing a stale one — see #1014. Name alone
            // matters too, not just id: a DM's `activeChannelName` can
            // still read the `directChannelDisplayName` fallback
            // ("Direct message") at mount, before `useChapterRoster()` /
            // `useMemberDisplayNames()` resolve the participant's real
            // name a moment later — same `activeChannel.id` throughout, so
            // an id-only key would never pick up the correction. Costs
            // focus/selection per switch, and can briefly seed the fresh
            // editor from the outgoing channel's still-loading draft until
            // `useChatChannel`'s async Dexie read resolves and the
            // `draft`-sync effect below corrects it — tracked as #1497,
            // pre-existing and not introduced by this `key`.
            key={`${activeChannel.id}:${activeChannelName}`}
            // Carried across the upgrade only, and only if the member was
            // actually typing in the shell. Called from Tiptap's `onCreate`,
            // never during render, and it answers `true` at most once — see
            // `claimShellFocus` above and `Composer`'s own prop doc.
            claimShellFocus={claimShellFocus}
            // The same ref, for the shell that stands in while the editor's
            // code loads (#5050).
            onShellFocusChange={(focused) => {
              shellFocus.current = focused;
            }}
            dropAttachRef={dropAttachRef}
            channelId={activeChannel.id}
            channelName={activeChannelName}
            isDirect={
              activeChannel.type === "DM" || activeChannel.type === "GROUP_DM"
            }
            isReadOnly={!!activeChannel.is_read_only}
            isAuditLog={activeChannel.is_audit_log === true}
            // Undefined (not yet through the server's capability
            // projection) is left to `Composer`'s own default, which
            // resolves to `!isReadOnly` rather than an unconditional
            // `true` — the safe fallback for a read-only channel whose
            // `can_post` hasn't arrived yet.
            canPost={activeChannel.can_post}
            timeoutNotice={timeoutNotice}
            draft={channel.draft}
            onChangeDraft={channel.setDraft}
            // `replyTo?.id`, not `replyToId`: the derived target is the one the
            // member can actually see staged. Reading the raw id would let a
            // send carry a reply whose strip resolved to nothing.
            ask={composerAsk}
            askUnknown={askAccess === "unknown"}
            onSend={(body, attachments, mentionPicks) => {
              const target = replyTo?.id ?? null;
              // Cleared before the await, not after: `channel.send` enqueues to
              // the Dexie outbox and resolves on its own schedule, and a strip
              // still standing after the message appears in the timeline reads
              // as "your reply didn't send" — and would silently attach itself
              // to whatever the member typed next. If the outbox refuses the
              // send, the composer hands it back through `onRestoreReply`.
              //
              // Only when the target belongs to THIS channel. Clearing
              // unconditionally reproduced the exact bug the channel-scoping
              // above exists to prevent: a member stages a reply in #general,
              // answers a ping in #random — that send wiped it — and comes back
              // to #general to a per-channel draft still in the composer and no
              // strip above it, so Enter posts the reply as a top-level message.
              if (replyTo) setReplyTarget(null);
              return channel.send(body, {
                replyToId: target,
                attachments,
                mentionPicks,
              });
            }}
            // Scheduled to post later (#4956), where the member may post:
            // the text, its files and the staged reply (#4971). The reply is
            // read and cleared as a send does, only once it is scheduled.
            onSchedule={
              activeChannel.can_post !== false
                ? async (body, attachments, mentionPicks, at) => {
                    const target = replyTo?.id ?? null;
                    await scheduleMessage.mutateAsync({
                      channelId: activeChannel.id,
                      content: body,
                      sendAt: at,
                      mentionPicks,
                      attachments: attachments.map(attachmentRequestBody),
                      replyToId: target,
                    });
                    // Unless another reply was staged while it was out.
                    if (target) {
                      setReplyTarget((current) =>
                        current?.messageId === target ? null : current,
                      );
                    }
                  }
                : undefined
            }
            // A GIF goes out as its own message (#4631); the reply strip
            // attaches to it as it would to typed text.
            onSendGif={
              gifs.available
                ? (gif) => {
                    const target = replyTo?.id ?? null;
                    if (replyTo) setReplyTarget(null);
                    void channel
                      .sendGif(gifToSend(gif, gifs.provider), {
                        replyToId: target,
                      })
                      .catch(() => {
                        if (target) restoreReply(target);
                      });
                  }
                : undefined
            }
            gifProvider={gifs.provider}
            onSlashDispatch={(command: SlashCommand, args: string) =>
              channel.dispatchSlash(
                command,
                args,
                announcementsChannelId,
                resolveMember,
              )
            }
            onOpenCommandForm={openCommandForm}
            commandForms={commandForms}
            renderPlusForm={renderPlusForm}
            plusDrafts={plusDraftsHere}
            onTyping={channel.emitTyping}
            isModuleEnabled={isModuleEnabled}
            recruitmentVocab={recruitmentVocab}
            canAnnounce={canAnnounce}
            permissions={permissionsPayload?.permissions}
            slashCommandsStatus={slashCommandsStatus}
            onRetrySlashCommands={onRetrySlashCommands}
            // Never `disabled` while offline: the send path enqueues to the
            // Dexie outbox before it touches the network, so gating the
            // composer would defeat the queue built to make composing-while-
            // offline work (`spec/ui/resilience/connection-state.md`). The
            // top bar's connection pill says so; this flag only refuses the
            // queueless slash commands.
            isOffline={channel.connection === "offline"}
            replyTo={replyTo}
            onCancelReply={cancelReply}
            onRestoreReply={restoreReply}
          />
        ) : null}
        {/*
          A message thread (#3785) replaces the message list inside the chat
          column, and Back returns to it. Drawn over the column rather than in
          its place, so the timeline keeps its scroll position underneath. On
          a wide window it is a column beside the chat instead (below).
        */}
        {threadBeside ? null : threadPanel}
      </section>

      {/*
        The open thread beside the chat on a wide window (#4297), in the
        members column's place.
      */}
      {threadBeside ? threadPanel : null}

      {/*
        Members, 240px on the right from 1280px (#3536), the same step as the
        channels column so the timeline reads as the floor between two rails.
        Hidden by CSS below `xl` rather than by the width hook, so the server's
        markup is already right for the member's width and remembered choice.
        Mounted while the channel list is still loading too (as a skeleton),
        so the timeline does not lose 240px a beat after first paint; it only
        goes away if the channel turns out to be a 1:1 DM.
      */}
      {memberColumnMounted ? (
        <aside
          aria-label="Members"
          // Hidden, not unmounted, under a thread beside the chat (#4297), so
          // the list's search is still there when the thread closes.
          hidden={threadBeside}
          className="hidden w-60 shrink-0 flex-col border-l border-border bg-surface-1 xl:flex"
        >
          {/*
            Reads only once the width hook confirms the column is on screen:
            below 1280px CSS hides it, and the sheet has its own copy.
          */}
          <ChannelMemberList
            channelId={activeChannel?.id ?? null}
            enabled={isWideChat}
            onOpenProfile={openProfileFromList}
          />
        </aside>
      ) : null}

      {popout ? (
        <MemberPopout
          userId={popout.userId}
          anchor={popout.anchor}
          side={popout.side}
          open={popoutOpen}
          onOpenChange={setPopoutOpen}
          identity={{
            name: nameFor(popout.userId),
            avatarUrl: avatarFor(popout.userId),
          }}
          onViewProfile={openProfileSheet}
        />
      ) : null}

      {/*
        Mounted from the first open on, so its chunk loads with that open
        rather than with the shell (#3716), and so it can animate closed.
      */}
      {profileUserId ? (
        <MemberDetailSheet
          open={profileOpen}
          onOpenChange={setProfileOpen}
          // Over the chat column, never over the page beside it (Paul,
          // 2026-11-19: no side cards).
          docked="here"
          backLabel="Back to chat"
          userId={profileUserId}
          identity={{
            name: nameFor(profileUserId),
            avatarUrl: avatarFor(profileUserId),
          }}
        />
      ) : null}

      {catchUp.dialogs}
      {confirmDialog}
      {canCreateChannels ? (
        <CreateChannelSheet
          open={createChannelIn !== undefined}
          docked="here"
          backLabel="Back to chat"
          onOpenChange={(open) => {
            if (!open) setCreateChannelIn(undefined);
          }}
          initialCategoryId={createChannelIn ?? null}
          // Open the new channel, as Discord does, so the officer lands where
          // the next step (drag it into place, post the first message) is.
          onCreated={(channelId) => {
            setSelectedChannelId(channelId);
            // One pane at a time (below `lg`, or beside a tool): show it.
            openThreadPane();
          }}
        />
      ) : null}
      {unblockFlow.confirmDialog}
      {blockFlow.confirmDialog}
      {/*
        The full event editor, from the + card's Event form's More options
        (#3983). Mounted from the first open on, so it can animate closed.
      */}
      {eventEditor ? (
        <EventEditorDialog
          open={eventEditor.open}
          docked="here"
          backLabel="Back to chat"
          onOpenChange={(open) =>
            setEventEditor((previous) =>
              previous ? { ...previous, open } : previous,
            )
          }
          mode="create"
          event={null}
          usingPreviewData={false}
          // Created: the + card's draft has become the event. One opened by
          // Find a time's Schedule leaves that draft alone.
          onSaved={() => {
            if (!eventEditor.findTime) {
              plusDrafts.drop(eventEditor.channelId, "event");
            }
          }}
          onCreated={scheduleFromEditor}
          initialName={eventEditor.name}
          initialDescription={eventEditor.description}
          initialLocation={eventEditor.location}
          initialPointValue={eventEditor.pointValue}
          initialStartAt={eventEditor.startAt}
          initialEndAt={eventEditor.endAt}
          postToChannelId={eventEditor.channelId}
          trackChatCard={channel.trackEventCard}
        />
      ) : null}
      <ReportMessageDialog
        key={reportTarget?.messageId ?? "closed"}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
      <TimeoutMemberDialog
        target={timeoutTarget}
        onClose={() => setTimeoutTarget(null)}
      />
      <MuteMemberDialog
        target={muteTarget}
        onClose={() => setMuteTarget(null)}
      />
      {/* Mounted only while open: its channel and roster reads have no
          work to do for a closed dialog. */}
      {forwardTarget ? (
        <ForwardMessageDialog
          key={forwardTarget.messageId}
          target={forwardTarget}
          nameFor={nameFor}
          viewerId={userId ?? null}
          onClose={() => setForwardTarget(null)}
        />
      ) : null}
    </div>
  );
  // A Find a time card's Schedule, wherever the card is drawn in this shell
  // (the timeline or a thread), opens the editor above (#6335).
  return (
    <FindTimeScheduleContext.Provider value={openFindTimeSchedule}>
      {shell}
    </FindTimeScheduleContext.Provider>
  );
}
