import { useEffect, useEffectEvent } from "react";
import type {
  FilesFailedNotice,
  FilesOnTheirWay,
} from "@repo/chat-core/sending-files";
import { isDirectChannel, MESSAGE_WORDS } from "@repo/validation";
import { viewedChannelId } from "./chat-activity";
import {
  conversationName,
  type ForwardableChannel,
} from "./forward-destinations";
import { useAllChannels } from "./shared-conversations";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/**
 * Says that a message didn't go because of its photos or files (#9543), in
 * an error toast with Try again, to a member who has left its conversation.
 * In the conversation the message says so itself.
 *
 * Mounted once by each app's shell, in a part of its own: it reads the
 * conversations and the roster, for the name.
 */
export function useNotSentNotice(
  messages: Pick<FilesOnTheirWay<unknown>, "onFailed">,
  /** The app's `errorToast`. */
  say: (said: { line: string; track: string; retry?: () => void }) => unknown,
): void {
  const channels = useAllChannels().data as
    readonly ForwardableChannel[] | undefined;
  const { byId } = useMemberDisplayNames();
  const viewerId = useViewerUserId();

  const lineFor = (channelId: string): string => {
    const channel = channels?.find(({ id }) => id === channelId);
    if (!channel) return MESSAGE_WORDS.notSent;
    const name = conversationName(channel, viewerId, byId);
    return isDirectChannel(channel)
      ? MESSAGE_WORDS.notSentTo(name)
      : MESSAGE_WORDS.notSentIn(name);
  };
  const hear = useEffectEvent(({ channelId, retry }: FilesFailedNotice) => {
    if (viewedChannelId() === channelId) return;
    say({
      line: lineFor(channelId),
      track: "chat: not sent",
      retry: retry ?? undefined,
    });
  });
  useEffect(() => messages.onFailed((notice) => hear(notice)), [messages]);
}
