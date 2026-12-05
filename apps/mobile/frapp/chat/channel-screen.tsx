import { useCallback, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { decorateThread } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useChannels,
  useConversationOpenMark,
  useConversationReadCursor,
  useMemberDisplayNames,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import {
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
} from "@repo/validation";
import { postRefusalHint, selectPostCapability } from "@/lib/chat/channel-list";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Wash } from "../ui/wash";
import { Composer } from "./composer";
import type { RowKit } from "./message-row";
import { Timeline } from "./timeline";

type ScreenChannel = {
  id: string;
  name: string;
  type: string;
  can_post?: boolean;
  is_read_only?: boolean;
  is_audit_log?: boolean;
  archived_at?: string | null;
};

/**
 * One channel on the phone (#6851, the phone's half of R6Chat), pushed over
 * the Chat tab with the way back to the list: the channel's name, its
 * messages, and the composer at the foot, which rises with the keyboard.
 *
 * Everything under it is today's chat, not a copy of it: the open channel's
 * messages, realtime and outbox (`useChatChannel`), the block list, and the
 * read cursor and "New" line (`useConversationReadCursor`, the hook web's
 * new chat reads too). Its connection goes to the app-wide pill while it is
 * the screen in front, so the conversation draws no pill of its own
 * (realtime-resilience rule 5).
 */
export function ChannelScreen({ channelId }: { channelId: string }) {
  const insets = useSafeAreaInsets();
  const channels = useChannels();
  const channel = useMemo(
    () =>
      ((channels.data ?? []) as ScreenChannel[]).find(
        (entry) => entry.id === channelId,
      ) ?? null,
    [channels.data, channelId],
  );
  const name = channel?.name ?? "";
  return (
    <View style={styles.screen}>
      <Wash />
      <View style={{ paddingTop: insets.top }}>
        <Header
          lead="back"
          backTo={CHANNEL_LIST_WORDS.list}
          title={name}
          thing={name || undefined}
        />
      </View>
      {channel ? (
        <Conversation key={channel.id} channel={channel} />
      ) : channels.data === undefined ? (
        channels.isError ? (
          <View style={styles.inset}>
            <ErrorCard
              title={CHANNEL_LIST_WORDS.failed}
              error={channels.error}
              retrying={channels.isFetching}
              onRetry={() => void channels.refetch()}
            />
          </View>
        ) : (
          <Waiting />
        )
      ) : (
        <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />
      )}
    </View>
  );
}

function Waiting() {
  return (
    <Skeleton label={CHANNEL_VIEW_WORDS.loading}>
      <SkeletonRow />
      <SkeletonRow width="long" />
      <SkeletonRow />
    </Skeleton>
  );
}

function Conversation({ channel }: { channel: ScreenChannel }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const chat = useChatChannel(channel.id);
  const viewerId = chat.viewerId;
  const { nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const { retry, discard } = chat;

  // The app-wide pill says how this conversation's link is, while it is
  // the screen in front: a screen pushed over it reports its own.
  useReportOpenChatTransport(focused ? chat.connection : null);

  const onUnreadError = useCallback(
    (error: unknown) => toast({ line: errorCopy(error) }),
    [],
  );
  const { markRead, stamped } = useConversationReadCursor(
    channel.id,
    onUnreadError,
  );
  const mark = useConversationOpenMark(channel.id, stamped);

  const { thread } = useThreadBlockList(chat.messages, viewerId);
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);

  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      authorOf: (message: ChatMessage) => ({
        name: resolveAuthorLabel(message, nameFor, null),
        src: resolveAuthorAvatar(message, avatarFor, undefined),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
      }),
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => void discard(message.client_message_id),
    }),
    [viewerId, nameFor, avatarFor, avatarTintFor, retry, discard],
  );

  const capability = selectPostCapability(channel);
  const refusal = capability.isAuditLog
    ? AUDIT_LOG_COMPOSER_NOTE
    : postRefusalHint(capability);
  const { loadOlder: pageOlder } = chat;
  const loadOlder = useCallback(() => void pageOlder(), [pageOlder]);

  const body =
    chat.messages.length === 0 ? (
      chat.loadError ? (
        <View style={styles.inset}>
          <ErrorCard
            title={CHANNEL_VIEW_WORDS.failed}
            error={chat.loadError}
            retrying={chat.isReloading}
            onRetry={chat.reload}
          />
        </View>
      ) : chat.isLoading ? (
        <Waiting />
      ) : (
        <View style={styles.fill}>
          <EmptyLine line={CHANNEL_VIEW_WORDS.empty} />
        </View>
      )
    ) : (
      <Timeline
        channelId={channel.id}
        name={channel.name}
        rows={rows}
        heldCount={thread.heldCount}
        kit={kit}
        mark={mark}
        onMarkRead={markRead}
        // Whether the loaded window reaches the read cursor is read off every
        // loaded message: a deleted one isn't drawn, but it still proves the
        // window reaches back that far.
        hasOlder={chat.hasOlder && !loadedReachesCursor(chat.messages, mark)}
        isLoadingOlder={chat.isLoadingOlder}
        olderError={chat.olderError}
        loadOlder={loadOlder}
      />
    );

  return (
    <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
      <View style={styles.fill}>{body}</View>
      <View style={{ paddingBottom: insets.bottom }}>
        {refusal ? (
          <Text style={styles.refusal}>{refusal}</Text>
        ) : (
          <Composer
            placeholder={COMPOSER_WORDS.channelPlaceholder(channel.name)}
            draft={chat.draft}
            onDraft={chat.setDraft}
            onSend={() => void chat.send(chat.draft)}
            canSend={chat.canSend}
            error={chat.sendError}
          />
        )}
      </View>
    </KeyboardAvoidingArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  inset: { paddingHorizontal: size.screenInset },
  refusal: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
    paddingHorizontal: size.screenInset,
    paddingVertical: space[3],
  },
});
