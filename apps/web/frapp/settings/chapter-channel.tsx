"use client";

import { useCallback } from "react";
import {
  CHAPTER_CHAT_WORDS,
  useChannels,
  usePermissionList,
} from "@repo/hooks";
import { asRows, useChannelTree } from "@repo/hooks/chapter-channels";
import { canSetChannelDisplayLock } from "@repo/hooks/use-chat";
import { canSetChannelBackground } from "@repo/hooks/use-chat-background";
import { can } from "@repo/validation";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { ChannelDetails } from "../chat/details-pane";
import {
  chatAddress,
  useGoToConversation,
  useOpenPane,
} from "../shell/open-channel";

/**
 * Settings › Chapter › Chat › Channels › one channel: the settings its
 * Details hold beside the conversation, as a page of the window, so going
 * through the chapter's channels never leaves Settings. Its members are read
 * in the conversation.
 */
export function ChannelView({
  channelId,
  onReports,
}: {
  channelId: string;
  /** Opens this channel's reports, a page under this one. */
  onReports: () => void;
}) {
  const channels = asRows<ChatChannel>(useChannels().data);
  const { failed, retry } = useChannelTree();
  const permissions = usePermissionList();
  const viewerId = useChatViewerId();
  const go = useGoToConversation();
  const openChannel = useCallback((id: string) => go(chatAddress(id)), [go]);
  const openPane = useOpenPane(openChannel);
  const channel = channels.find(({ id }) => id === channelId);
  if (!channel && failed) {
    return (
      <ErrorCard title={CHAPTER_CHAT_WORDS.channelsFailed} onRetry={retry} />
    );
  }
  if (!channel) {
    return (
      <Skeleton label={CHAPTER_CHAT_WORDS.channels}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <ChannelDetails
      key={channelId}
      channel={channel}
      canManage={can("channels:manage", permissions)}
      canLockDisplay={canSetChannelDisplayLock(channel, viewerId, permissions)}
      canSetBackground={canSetChannelBackground(channel, permissions)}
      onSeeReports={onReports}
      onSeeMembers={() => openPane(channelId, "members")}
    />
  );
}
