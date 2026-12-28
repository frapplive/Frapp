import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { blockClearance } from "@repo/chat-core/blocks";
import { setMessagePinned } from "@repo/chat-core/chat-client";
import { canChangeMessagePin } from "@repo/chat-core/message-actions";
import { isViewableImage } from "@repo/chat-core/attachments";
import { cardLine } from "@repo/chat-core/message-marks";
import { pinnedByName } from "@repo/chat-core/pins";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { formatDay } from "@repo/formatting";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useBlockedUserIds,
  useChannels,
  useMemberDisplayNames,
  useMyPermissions,
  usePinnedMessages,
  useViewerUserId,
  type MessageAttachment,
} from "@repo/hooks";
import { forwardedFacts } from "@repo/hooks/chat-row-facts";
import { failureLine } from "@repo/hooks/error-copy";
import {
  MentionChipTargetsContext,
  useMentionChips,
} from "@repo/hooks/mention-chips";
import { unpinWithUndo } from "@repo/hooks/unpin-with-undo";
import {
  can,
  isDirectChannel,
  MESSAGE_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { withFailureMessage } from "@/lib/chat/use-chat-channel";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { MessageWords } from "@repo/ui/phone/message-words";
import { emojiText } from "@repo/ui/phone/emoji";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { type MenuEntry, MoreMenu } from "@repo/ui/phone/menu";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { ForwardedCard } from "./forwarded-card";
import { requestJump } from "./jump-request";
import { MessageBody, parseMessageBody } from "./message-body";
import { MessageAttachments, MessageGifTile } from "./message-files";
import { MessagePhotoViewer } from "./photo-viewer";
import { useScreenChannel } from "./screen-channel";

/**
 * A conversation's pinned messages on the phone (#6993, the phone's half of
 * web's `PinnedPane`, R15Messages), pushed over it from its More: each pin
 * as the whole message, newest pin first. A press goes back to the
 * conversation and to the message (`jump-request.ts`). Who can pin also has
 * the pin's own More, with Go to message and Unpin (#7899: a More of Go to
 * message alone would only repeat the press, so nobody else has one), by
 * the shared rule the press-and-hold menu and the server use
 * (`canChangeMessagePin`: `channels:manage`, and in the audit log a pin
 * from before it was read-only can still come off).
 *
 * It lists every pin the conversation has (`GET /v1/channels/{id}/pins`),
 * not only those already loaded. A pin from a member the viewer blocked is
 * left out and counted, never drawn (`sender_blocked`). The line under a
 * pin names who pinned it, "Pinned by Jordan · November 22", as web's does
 * (#7220), and reads "Pinned November 22" when no one can be named: a pin
 * from before the server kept the pinner, or a pinner the viewer blocked
 * (`pinnedByName`).
 */
export function PinnedScreen({ channelId }: { channelId: string }) {
  const mentionTargets = useMentionTargets();
  const router = useRouter();
  const { channel } = useScreenChannel(channelId);
  const pins = usePinnedMessages(channelId);
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("channels:manage", permissions);
  const isAuditLog = channel?.is_audit_log === true;
  const unpin = useUnpin(channelId);

  const { shown, hidden } = useMemo(() => {
    const rows = Array.isArray(pins.data)
      ? (pins.data as Parameters<typeof normalizeRow>[0][]).map(normalizeRow)
      : [];
    const live = rows.filter((message) => !message.is_deleted);
    return {
      shown: live.filter((message) => !message.sender_blocked),
      hidden: live.filter((message) => message.sender_blocked).length,
    };
  }, [pins.data]);

  const go = (messageId: string) => {
    requestJump(channelId, messageId);
    router.back();
  };

  let body;
  if (pins.isError && !pins.data) {
    body = (
      <ErrorCard
        title={SIDE_PANE_WORDS.pinnedFailed}
        error={pins.error}
        retrying={pins.isFetching}
        onRetry={() => void pins.refetch()}
      />
    );
  } else if (!pins.data) {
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
        {shown.map((message) => (
          <PinnedMessage
            key={message.id}
            message={message}
            canUnpin={canChangeMessagePin(message, canManage, isAuditLog)}
            onGo={go}
            onUnpin={unpin}
          />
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

/**
 * Unpins one message: the same write the press-and-hold menu's Unpin
 * makes, then the list is read again. A refusal says the server's reason
 * where chat-core has one (`withFailureMessage`), else web's pinned list's
 * words.
 */
function useUnpin(channelId: string) {
  const ctx = useChatActionContext().ctx;
  const queryClient = useQueryClient();
  const setPinned = (messageId: string, pinned: boolean) => {
    const failed = pinned
      ? SIDE_PANE_WORDS.repinFailed
      : SIDE_PANE_WORDS.unpinFailed;
    return withFailureMessage(async (onError) => {
      if (!ctx) throw new Error("not ready");
      await setMessagePinned(
        { ...ctx, onError },
        { channelId, messageId, pinned },
      );
    }, failed)
      .catch((error: unknown) => {
        errorToast({ line: failureLine(error, failed) });
        throw error;
      })
      .finally(
        () =>
          void queryClient.invalidateQueries({
            queryKey: ["channels", channelId, "pins"],
          }),
      );
  };
  return (messageId: string) => unpinWithUndo(messageId, setPinned, toast);
}

/** One pin: who wrote it and when, the whole message, and when it was pinned. */
function PinnedMessage({
  message,
  canUnpin,
  onGo,
  onUnpin,
}: {
  message: ChatMessage;
  canUnpin: boolean;
  onGo: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}) {
  const { nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const chips = useMentionChips(message);
  const parsed = useMemo(
    () => parseMessageBody(message.content, chips),
    [message.content, chips],
  );
  const viewerId = useViewerUserId();
  const blockList = useBlockedUserIds();
  const author = resolveAuthorLabel(message, nameFor, null);
  const pinner = pinnedByName(message, viewerId, blockList, nameFor);
  const pinnedDay = formatDay(message.pinned_at);
  const asLine = cardLine(message);
  const forwarded = message.forwarded_from;
  const channels = useChannels().data;
  const facts = forwardedFacts(message, {
    nameFor,
    blockState: { ...blockList, cleared: blockClearance.snapshot(viewerId) },
    viewerId,
    channels,
  });
  const [files, setFiles] = useState<readonly MessageAttachment[] | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  // A menu of Go to message alone would only repeat the press (#7899): who
  // can't unpin gets no More, and a press does it.
  const entries: MenuEntry[] | null = canUnpin
    ? [
        {
          label: SIDE_PANE_WORDS.goToMessage,
          icon: "goTo",
          onSelect: () => onGo(message.id),
        },
        {
          label: MESSAGE_MENU_WORDS.unpin,
          icon: "unpin",
          onSelect: () => onUnpin(message.id),
        },
      ]
    : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={SIDE_PANE_WORDS.goToMessage}
      onPress={() => onGo(message.id)}
      style={({ pressed }) => [styles.pin, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <Face
          name={author}
          src={resolveAuthorAvatar(message, avatarFor, undefined)}
          tint={message.sender_id ? avatarTintFor(message.sender_id) : null}
          size="small"
        />
        <Text numberOfLines={1} style={styles.author}>
          {emojiText(author, "label")}
        </Text>
        <Text style={styles.quiet}>{formatDay(message.created_at)}</Text>
        <View style={styles.fill} />
        {entries ? (
          <MoreMenu
            size="small"
            label={moreLabel(SIDE_PANE_WORDS.pinOf(author))}
            entries={entries}
          />
        ) : null}
      </View>
      <View style={styles.words}>
        {asLine === null && parsed.empty ? null : (
          <MessageWords size="row" quiet={asLine !== null}>
            {asLine === null ? (
              <MessageBody parsed={parsed} />
            ) : (
              emojiText(asLine, "label")
            )}
          </MessageWords>
        )}
        {forwarded && facts ? (
          <ForwardedCard
            forwarded={forwarded}
            facts={facts}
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
      </View>
      {files ? (
        <MessagePhotoViewer
          photos={files.filter((file) => isViewableImage(file.content_type))}
          openId={viewing}
          onShow={setViewing}
          onClose={() => setViewing(null)}
          sender={author}
          sentAt={message.created_at}
          onGoTo={() => onGo(message.id)}
        />
      ) : null}
      {pinnedDay ? (
        <View style={styles.pinnedOn}>
          <Symbol name="pin" size="small" tint={color.textMuted} />
          <Text numberOfLines={1} style={[styles.quiet, styles.shrink]}>
            {emojiText(
              pinner
                ? SIDE_PANE_WORDS.pinnedByOn(pinner, pinnedDay)
                : SIDE_PANE_WORDS.pinnedOn(pinnedDay),
              "small",
            )}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2.5], paddingHorizontal: size.screenInset },
  hidden: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
  },
  pin: {
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: space[3],
    paddingTop: space[2],
    paddingBottom: space[3],
  },
  pressed: { backgroundColor: color.fillActive },
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  author: {
    ...text("label", "semibold"),
    flexShrink: 1,
    color: color.text,
  },
  quiet: { ...text("small"), color: color.textMuted },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  words: { gap: space[1], paddingTop: space[1] },
  pinnedOn: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    paddingTop: space[2],
  },
});
