import { View } from "react-native";
import { useRouter } from "expo-router";
import type { MemberThread } from "@repo/hooks";
import {
  sidebarThreadRowLabel,
  sidebarThreadTitle,
} from "@repo/chat-core/threads";
import type { RawChatMessage } from "@repo/chat-core/types";
import { CHANNEL_LIST_WORDS } from "@repo/validation";
import { openArrival } from "@/lib/notifications/open-arrival";
import { channelPath, threadPath } from "../shell/places";
import { ThreadRow } from "@repo/ui/phone/thread-row";

/**
 * A conversation's active threads, indented under its row on chat home and
 * on Messages (#5277, #5300; Paul, 2026-12-17: "threads show up like they
 * do in discord"), web's `ThreadRows`: a line from the
 * conversation's mark curving into each thread, named by its parent's
 * words. Which threads show is `sidebarThreadsByChannel`'s rule; a
 * conversation with none draws nothing here.
 *
 * A thread with replies new to the member reads as an unread channel does
 * (bold, with the dot, no number: a thread reply is not direct address); a
 * muted one is faint. A tap opens the thread with its channel under it, as a
 * thread push's tap does (`openArrival`), so back returns to the channel and
 * the channel's realtime carries the thread's replies.
 *
 * `lead` is where the line drops from: the middle of a channel's mark, or of
 * a conversation's face on Messages.
 */
export function ThreadRows({
  threads,
  ...rest
}: Omit<ThreadListProps, "threads"> & {
  threads: readonly MemberThread[] | undefined;
}) {
  // Most conversations have none: they draw nothing and read no router.
  if (!threads || threads.length === 0) return null;
  return <ThreadList threads={threads} {...rest} />;
}

interface ThreadListProps {
  threads: readonly MemberThread[];
  /** `#general`, or a conversation's people, for the spoken label. */
  channelLabel: string;
  lead?: "channel" | "face";
}

function ThreadList({
  threads,
  channelLabel,
  lead = "channel",
}: ThreadListProps) {
  const router = useRouter();
  return (
    <View
      accessibilityLabel={CHANNEL_LIST_WORDS.threadsIn(channelLabel)}
      testID="thread-rows"
    >
      {threads.map((thread, index) => {
        const title = sidebarThreadTitle(
          thread.root as unknown as RawChatMessage,
        );
        const unread = thread.unread_count > 0;
        const muted = thread.state === "muted";
        return (
          <ThreadRow
            key={thread.thread_root_id}
            title={title}
            label={sidebarThreadRowLabel({
              rootText: title,
              channelLabel,
              muted,
              unreadCount: thread.unread_count,
            })}
            state={unread ? "unread" : muted ? "muted" : undefined}
            last={index === threads.length - 1}
            from={lead}
            onPress={() =>
              openArrival(router, {
                path: threadPath(thread.channel_id, thread.thread_root_id),
                under: channelPath(thread.channel_id),
              })
            }
          />
        );
      })}
    </View>
  );
}
