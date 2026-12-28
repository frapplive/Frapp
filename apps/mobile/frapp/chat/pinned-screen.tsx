import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { isViewableImage } from "@repo/chat-core/attachments";
import { useMyPermissions, type MessageAttachment } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  MentionChipTargetsContext,
  useMentionChips,
} from "@repo/hooks/mention-chips";
import { unpinWithUndo } from "@repo/hooks/unpin-with-undo";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { type Pin, usePinnedList } from "@repo/hooks/use-pinned-list";
import { can, isDirectChannel, SIDE_PANE_WORDS } from "@repo/validation";
import { writePinned } from "@/lib/chat/use-chat-channel";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { color, size, space, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { MessageWords } from "@repo/ui/phone/message-words";
import { PinnedMessage } from "@repo/ui/phone/pinned-message";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { ForwardedCard } from "./forwarded-card";
import { requestJump } from "./jump-request";
import { MessageBody, parseMessageBody } from "./message-body";
import { MessageAttachments, MessageGifTile } from "./message-files";
import { MessagePhotoViewer } from "./photo-viewer";
import { useScreenChannel } from "./screen-channel";
import { systemAvatar } from "./system-avatar";

/**
 * A conversation's pinned messages on the phone (#6993, the phone's half of
 * web's `PinnedPane`, R15Messages), pushed over it from its More: each pin
 * as the whole message, newest pin first. A press goes back to the
 * conversation and to the message (`jump-request.ts`). Who can pin also has
 * the pin's own More, by the shared rule the press-and-hold menu and the
 * server use (`canChangeMessagePin`). What it lists and how each pin is named
 * are web's too (`usePinnedList`).
 */
export function PinnedScreen({ channelId }: { channelId: string }) {
  const mentionTargets = useMentionTargets();
  const router = useRouter();
  const { channel } = useScreenChannel(channelId);
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("channels:manage", permissions);
  const {
    read,
    hidden,
    pins: shown,
  } = usePinnedList({
    channelId,
    canManage,
    isAuditLog: channel?.is_audit_log === true,
    systemAvatar,
  });
  const unpin = useUnpin(channelId);

  const go = (messageId: string) => {
    requestJump(channelId, messageId);
    router.back();
  };

  let body;
  if (read.isError && !read.data) {
    body = (
      <ErrorCard
        title={SIDE_PANE_WORDS.pinnedFailed}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else if (!read.data) {
    body = (
      <Skeleton label={SIDE_PANE_WORDS.pinnedLoading}>
        <SkeletonRow width="long" />
        <SkeletonRow />
      </Skeleton>
    );
  } else {
    body = (
      <View style={styles.list}>
        {shown.length === 0 && hidden === 0 ? (
          <EmptyPlace place="pinned" />
        ) : null}
        {shown.map((pin) => (
          <PinCard key={pin.message.id} pin={pin} onGo={go} onUnpin={unpin} />
        ))}
        {hidden > 0 ? (
          <Text style={styles.hidden}>
            {SIDE_PANE_WORDS.pinsHidden(hidden)}
          </Text>
        ) : null}
      </View>
    );
  }

  const name = channel
    ? isDirectChannel(channel)
      ? undefined
      : `# ${channel.name}`
    : undefined;
  return (
    <Screen
      bar={{ backTo: name }}
      refreshable
      header={<Header title={SIDE_PANE_WORDS.pinned} />}
    >
      {/* Its rows read their `@` words against the chapter's names and
          roles, as the channel's do (#7602). */}
      <MentionChipTargetsContext.Provider value={mentionTargets}>
        {body}
      </MentionChipTargetsContext.Provider>
    </Screen>
  );
}

/** Unpins one message, as the press-and-hold menu's Unpin does, with an Undo. */
function useUnpin(channelId: string) {
  const { ctx } = useChatActionContext();
  const queryClient = useQueryClient();
  const setPinned = (messageId: string, pinned: boolean) =>
    writePinned(ctx, queryClient, { channelId, messageId, pinned }).catch(
      (error: unknown) => {
        const failed = pinned
          ? SIDE_PANE_WORDS.repinFailed
          : SIDE_PANE_WORDS.unpinFailed;
        errorToast({ line: failureLine(error, failed) });
        throw error;
      },
    );
  return (messageId: string) => unpinWithUndo(messageId, setPinned, toast);
}

/** One pin, with what its message holds drawn as its row draws it. */
function PinCard({
  pin: { message, author, day, pinned, line, forwarded, canUnpin },
  onGo,
  onUnpin,
}: {
  pin: Pin<number>;
  onGo: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}) {
  const chips = useMentionChips(message);
  const parsed = useMemo(
    () => parseMessageBody(message.content, chips),
    [message.content, chips],
  );
  const [files, setFiles] = useState<readonly MessageAttachment[] | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const go = () => onGo(message.id);
  return (
    <PinnedMessage
      author={{ name: author.name, src: author.src, tint: author.tint }}
      day={day}
      pinned={pinned}
      onGo={go}
      onUnpin={canUnpin ? () => onUnpin(message.id) : undefined}
    >
      {line !== null ? (
        <MessageWords size="row" quiet>
          {emojiText(line, "label")}
        </MessageWords>
      ) : parsed.empty ? null : (
        <MessageWords size="row">
          <MessageBody parsed={parsed} />
        </MessageWords>
      )}
      {message.forwarded_from && forwarded ? (
        <ForwardedCard
          forwarded={message.forwarded_from}
          facts={forwarded}
          gif={(gif) => <MessageGifTile gif={gif} own={false} />}
        />
      ) : null}
      {message.gif ? <MessageGifTile gif={message.gif} own={false} /> : null}
      {message.attachment_count > 0 ? (
        <MessageAttachments
          message={message}
          own={false}
          onRead={setFiles}
          onOpenPhoto={setViewing}
        />
      ) : null}
      {files ? (
        <MessagePhotoViewer
          photos={files.filter((file) => isViewableImage(file.content_type))}
          openId={viewing}
          onShow={setViewing}
          onClose={() => setViewing(null)}
          sender={author.name}
          sentAt={message.created_at}
          onGoTo={go}
        />
      ) : null}
    </PinnedMessage>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2.5], paddingHorizontal: size.screenInset },
  hidden: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
  },
});
