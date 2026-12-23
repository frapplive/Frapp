"use client";

import { useMemo } from "react";
import {
  FIND_TIME_LINK_FAILED_TITLE,
  findTimeNotLinkedLine,
} from "@repo/chat-core/find-times";
import type { FindTimeScheduleLink } from "@repo/chat-core/find-time-schedule";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { canSetChannelBackground, canSetChannelDisplayLock } from "@repo/hooks";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import {
  CONVERSATION_MENU_WORDS,
  SIDE_PANE_WORDS,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { chatDeepLink } from "@/lib/chat/chat-links";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { NewEventPane } from "../events/event-form";
import { toastLine } from "../root/toast-bridge";
import { useGoToConversation } from "../shell/open-channel";
import { errorToast, toast } from "../ui/toast";
import { CreatePane } from "./create-pane";
import { DetailsPane } from "./details-pane";
import { FormPagePane } from "./form-pages";
import { LinksPane } from "./links-pane";
import { MeetingPane } from "./meeting-pane";
import { MembersPane } from "./members-pane";
import { PinnedPane } from "./pinned-pane";
import { SearchPane, type SearchHit } from "./search-pane";
import type { SidePane } from "./side-pane";
import { ThreadPane, type ThreadTools } from "./thread-pane";
import type { ConversationPanes } from "./use-conversation-panes";

/**
 * The one pane beside a conversation (R6Chat, R6Thread, R15Messages), drawn
 * from what `useConversationPanes` says is open: a thread, who is in it, a
 * search inside it, its links or pinned messages, a form the plus or a card
 * opened, its next meeting, or a channel's details.
 */
export function ConversationSide({
  side,
  panes,
  channel,
  title,
  heading,
  direct,
  viewerId,
  permissions,
  canManage,
  isAuditLog,
  chat,
  tools,
  meeting,
  seeded,
  editingCard,
  stageCard,
  onGo,
  onOpenMember,
  openMemberId,
}: {
  side: SidePane;
  panes: ConversationPanes;
  channel: ChatChannel;
  title: string;
  /** What the pane's way back calls the conversation. */
  heading: string;
  direct: boolean;
  viewerId: string | null;
  permissions: readonly string[] | undefined;
  canManage: boolean;
  isAuditLog: boolean;
  chat: ReturnType<typeof useChatChannel>;
  /** What a thread shares with the conversation. */
  tools: ThreadTools;
  meeting: ChannelMeetingEvent | null;
  /** Goes up when a typed command fills a form, so it opens afresh. */
  seeded: number;
  /** The card waiting in the box, while this pane is its own form again. */
  editingCard: ComposerCard | null;
  stageCard: (card: ComposerCard | null) => void;
  /** Goes to one of the conversation's messages. */
  onGo: (messageId: string) => void;
  onOpenMember: (userId: string, anchor: HTMLElement) => void;
  /** Whose card is open from the member list. */
  openMemberId: string | null;
}) {
  const channelId = channel.id;
  const go = useGoToConversation();
  const back = panes.backTo(heading);
  const { setPinned } = chat;
  const byId = useMemo(
    () => new Map(chat.messages.map((message) => [message.id, message])),
    [chat.messages],
  );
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
  const openHit = (hit: SearchHit) => {
    if (hit.channelId === channelId) onGo(hit.messageId);
    // Another conversation: its own address, with the message to go to. A
    // direct one named on `/chat` moves to Messages, as every link does.
    else go(chatDeepLink(hit));
  };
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
  return side.kind === "thread" ? (
    <ThreadPane
      key={side.rootId}
      channelId={channelId}
      name={title}
      direct={direct}
      rootId={side.rootId}
      heldRoot={byId.get(side.rootId) ?? null}
      tools={tools}
      seek={panes.threadSeek}
      onSought={panes.threadSought}
      onClose={panes.closeThread}
      back={back}
    />
  ) : side.kind === "members" ? (
    <MembersPane
      onOpenMember={onOpenMember}
      openId={openMemberId}
      channelId={channelId}
      title={
        channel.type === "GROUP_DM" ? CONVERSATION_MENU_WORDS.people : undefined
      }
      onClose={panes.closeMembers}
      back={back}
    />
  ) : side.kind === "search" ? (
    <SearchPane
      channelId={channelId}
      name={title}
      direct={direct}
      onOpen={openHit}
      onClose={panes.close}
      back={back}
    />
  ) : side.kind === "links" ? (
    <LinksPane channelId={channelId} onClose={panes.close} back={back} />
  ) : side.kind === "pinned" ? (
    <PinnedPane
      channelId={channelId}
      loadedPins={loadedPins}
      canManage={canManage}
      isAuditLog={isAuditLog}
      onGo={onGo}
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
      onClose={panes.close}
      back={back}
    />
  ) : side.kind === "poll" || side.kind === "event" || side.kind === "task" ? (
    <CreatePane
      key={`${channelId}:${side.kind}:${seeded}:${editingCard ? "edit" : "new"}`}
      kind={side.kind}
      channelId={channelId}
      viewerId={viewerId}
      stage={stageCard}
      editing={editingCard?.draft}
      posts={{
        poll: (poll) => chat.sendPoll(channelId, poll),
        event: (input) => chat.postEvent(channelId, input),
        task: (input) => chat.postTask(channelId, input),
        findTime: (card) => chat.sendFindTime(channelId, card),
      }}
      onClose={panes.close}
      back={back}
    />
  ) : side.kind === "schedule" ? (
    <NewEventPane
      key={side.schedule.template.key}
      template={{ ...side.schedule.template, track: chat.trackEventCard }}
      viewerId={viewerId}
      onClose={panes.close}
      onCreated={(eventId, name) => {
        panes.close();
        linkScheduled(side.schedule.link, eventId, name);
      }}
      back={back}
    />
  ) : side.kind === "form" ? (
    <FormPagePane
      // The conversation's live copy, so a close or a delete reaches it.
      live={byId.get(side.message.id)}
      pressed={side.message}
      view={side.view}
      onClose={panes.close}
      back={back}
    />
  ) : side.kind === "meeting" ? (
    // A meeting that ended while its pane was open leaves with it.
    meeting ? (
      <MeetingPane
        key={meeting.id}
        eventId={meeting.id}
        onClose={panes.close}
        back={back}
      />
    ) : null
  ) : side.kind === "details" ? (
    <DetailsPane
      channel={channel}
      canManage={canManage}
      canLockDisplay={canSetChannelDisplayLock(channel, viewerId, permissions)}
      canSetBackground={canSetChannelBackground(channel, permissions)}
      onSeeMembers={panes.showMembers}
      onSeeList={panes.swapTo}
      onClose={panes.close}
      back={back}
    />
  ) : null;
}
