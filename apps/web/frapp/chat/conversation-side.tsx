"use client";

import { useCallback, useContext, useMemo } from "react";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { canSetChannelBackground, canSetChannelDisplayLock } from "@repo/hooks";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import { isCreateKind } from "@repo/hooks/create-drafts";
import { isCouncilRow, isGroupRow } from "@repo/hooks/shared-conversations";
import { unpinWithUndo } from "@repo/hooks/unpin-with-undo";
import { CONVERSATION_MENU_WORDS, isGroupConversation } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { chatDeepLink, PANE_PARAMS } from "@/lib/chat/chat-links";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { MovePageContext, type MovePage } from "@repo/hooks/still-here";
import { useOpen } from "@repo/ui/web/page-move";
import { toast } from "@repo/ui/web/toast";
import { AskTaskPane } from "../tasks/task-form";
import { CreatePane } from "./create-pane";
import { DetailsPane } from "./details-pane";
import { ScheduledNewEventPane } from "./find-time-schedule-pane";
import { FormPagePane } from "./form-pages";
import { rememberedFormRow } from "./form-rows";
import { LinksPane } from "./links-pane";
import { MeetingPane } from "./meeting-pane";
import { MembersPane, SharedMembersPane } from "./members-pane";
import { PinnedPane } from "./pinned-pane";
import { SearchPane, type SearchHit } from "./search-pane";
import { finishOwn } from "../shell/screen-history";
import { namesPane, type SidePane } from "./side-pane";
import { SidePaneFrame } from "./side-pane-frame";
import { ThreadPane, type ThreadTools } from "./thread-pane";
import type { ConversationPanes, DrawnPane } from "./use-conversation-panes";

/**
 * A pane of a conversation's own (R6Chat, R6Thread, R15Messages), drawn where
 * `useConversationPanes` says it stands: a thread, who is in it, a search
 * inside it, its links or pinned messages, a form the plus or a card opened,
 * its next meeting, or a channel's details.
 */
export function ConversationSide({
  drawn: { pane, place, back, top },
  ...rest
}: SideProps & { drawn: DrawnPane }) {
  const { panes, heading, channel } = rest;
  return (
    <SidePaneFrame
      place={place}
      heading={heading}
      back={back}
      quiet={panes.quiet}
      top={top}
      onClose={panes.closeSide}
    >
      <MovePageContext value={useFinishesPane(channel.id, pane)}>
        <SidePaneBody {...rest} side={pane} seen={place !== "hidden"} />
      </MovePageContext>
    </SidePaneFrame>
  );
}

/**
 * How a form in the pane leaves once its post lands. The pane is part of the
 * conversation's address, so the steps back to that are without it too: the
 * member may have gone on to another conversation while it was posting.
 */
function useFinishesPane(channelId: string, pane: SidePane): MovePage {
  const movePage = useContext(MovePageContext);
  return useCallback(
    (move, here) => {
      movePage(move, here);
      finishOwn(
        namesPane(channelId, pane),
        Object.fromEntries(PANE_PARAMS.map((name) => [name, null])),
      );
    },
    [movePage, channelId, pane],
  );
}

type SideProps = {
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
  /** A form is posting here: its message is at the newest. */
  onPosting: () => void;
  /** Goes to one of the conversation's messages. */
  onGo: (messageId: string) => void;
  onOpenMember: (userId: string, anchor: HTMLElement) => void;
  /** Whose card is open from the member list. */
  openMemberId: string | null;
};

function SidePaneBody({
  side,
  seen,
  panes,
  channel,
  title,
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
  onPosting,
  onGo,
  onOpenMember,
  openMemberId,
}: SideProps & {
  side: SidePane;
  /** It is on screen, or under what took its place. */
  seen: boolean;
}) {
  const channelId = channel.id;
  const open = useOpen();
  const { setPinned } = chat;
  const byId = useMemo(
    () => new Map(chat.messages.map((message) => [message.id, message])),
    [chat.messages],
  );
  // As what the composer sends: wherever the list is, it goes to the newest,
  // so the member sees what they posted.
  const posting =
    <Args extends unknown[], Posted>(post: (...args: Args) => Posted) =>
    (...args: Args) => {
      onPosting();
      return post(...args);
    };
  const openHit = (hit: SearchHit) => {
    if (hit.channelId === channelId) {
      onGo(hit.messageId);
      return;
    }
    // Another conversation is read in the middle, at the message, and the
    // results stay here to go on to the next from.
    open(chatDeepLink(hit), "result");
  };
  if (side.kind === "thread") {
    return (
      <ThreadPane
        channelId={channelId}
        name={title}
        direct={direct}
        rootId={side.rootId}
        heldRoot={byId.get(side.rootId) ?? null}
        tools={tools}
        shown={seen}
        seek={panes.threadSeek}
        onSought={panes.threadSought}
      />
    );
  }
  if (isCreateKind(side.kind)) {
    return (
      <CreatePane
        key={`${side.kind}:${seeded}:${editingCard ? "edit" : "new"}`}
        kind={side.kind}
        channelId={channelId}
        viewerId={viewerId}
        stage={stageCard}
        editing={editingCard?.draft}
        posts={{
          poll: posting((poll) => chat.sendPoll(channelId, poll)),
          event: posting((input) => chat.postEvent(channelId, input)),
          task: posting((input) => chat.postTask(channelId, input)),
          findTime: posting((card) => chat.sendFindTime(channelId, card)),
        }}
        onDone={panes.close}
      />
    );
  }
  switch (side.kind) {
    case "members":
      return isCouncilRow(channel) || isGroupRow(channel) ? (
        <SharedMembersPane
          channel={channel}
          onOpenMember={onOpenMember}
          openId={openMemberId}
        />
      ) : (
        <MembersPane
          onOpenMember={onOpenMember}
          openId={openMemberId}
          channelId={channelId}
          title={
            isGroupConversation(channel)
              ? CONVERSATION_MENU_WORDS.people
              : undefined
          }
        />
      );
    case "search":
      return (
        <SearchPane
          channelId={channelId}
          name={title}
          direct={direct}
          onOpen={openHit}
        />
      );
    case "links":
      return <LinksPane channelId={channelId} />;
    case "pinned":
      return (
        <PinnedPane
          channelId={channelId}
          canManage={canManage}
          isAuditLog={isAuditLog}
          onGo={onGo}
          onUnpin={(messageId) => unpinWithUndo(messageId, setPinned, toast)}
        />
      );
    case "schedule":
      return (
        <ScheduledNewEventPane
          key={side.schedule.template.key}
          schedule={side.schedule}
          chat={{ ...chat, trackEventCard: posting(chat.trackEventCard) }}
          viewerId={viewerId}
          onDone={panes.close}
        />
      );
    case "suggested-task": {
      const { suggestionId, ...form } = side.form;
      return (
        <AskTaskPane
          key={suggestionId}
          {...form}
          inCard={false}
          onClose={panes.close}
        />
      );
    }
    case "form":
      return (
        <FormPagePane
          key={side.messageId}
          // The conversation's live copy, so a close or a delete reaches it.
          live={byId.get(side.messageId)}
          pressed={rememberedFormRow(side.messageId)}
          waits={chat.isLoading}
          onDone={panes.close}
        />
      );
    case "meeting":
      // A meeting that ended while its pane was open leaves with it.
      return meeting ? (
        <MeetingPane key={meeting.id} eventId={meeting.id} />
      ) : null;
    case "details":
      return (
        <DetailsPane
          channel={channel}
          canManage={canManage}
          canLockDisplay={canSetChannelDisplayLock(
            channel,
            viewerId,
            permissions,
          )}
          canSetBackground={canSetChannelBackground(channel, permissions)}
          onSeeMembers={() => panes.openFromDetails("members")}
          onSeeLinks={() => panes.openFromDetails("links")}
        />
      );
    default:
      return null;
  }
}
