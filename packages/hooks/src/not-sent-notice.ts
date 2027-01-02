import { useEffect, useEffectEvent, useRef } from "react";
import type {
  FilesFailedNotice,
  FilesOnTheirWay,
} from "@repo/chat-core/sending-files";
import { isDirectChannel, MESSAGE_WORDS } from "@repo/validation";
import { onChannelViewed, viewedChannelId } from "./chat-activity";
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
 * In the conversation the message says so itself. The toast goes as its
 * member opens that conversation, and once the message is tried again or
 * dropped.
 *
 * Mounted once by each app's shell, in a part of its own: it reads the
 * conversations and the roster, for the name.
 */
export function useNotSentNotice(
  messages: Pick<FilesOnTheirWay<unknown>, "onFailed">,
  /** The app's toasts. */
  toast: {
    say: (said: { line: string; track: string; retry?: () => void }) => number;
    dismiss: (id: number) => unknown;
  },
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
  /** The toasts that may still show, each by its conversation. */
  const said = useRef(new Map<number, string>());
  const over = useEffectEvent((id: number) => {
    if (said.current.delete(id)) toast.dismiss(id);
  });
  const hear = useEffectEvent(({ channelId, retry }: FilesFailedNotice) => {
    if (viewedChannelId() === channelId) return;
    const id = toast.say({
      line: lineFor(channelId),
      track: "chat: not sent",
      retry: retry ?? undefined,
    });
    said.current.set(id, channelId);
    return () => over(id);
  });
  useEffect(() => messages.onFailed((notice) => hear(notice)), [messages]);
  useEffect(
    () =>
      onChannelViewed((viewed) => {
        for (const [id, channelId] of [...said.current]) {
          if (channelId === viewed) over(id);
        }
      }),
    [],
  );
}
