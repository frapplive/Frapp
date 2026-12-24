import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { setMessagePinned } from "@repo/chat-core/chat-client";
import { canChangeMessagePin } from "@repo/chat-core/message-actions";
import { pinnedByName } from "@repo/chat-core/pins";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { formatDay } from "@repo/formatting";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useBlockedUserIds,
  useMemberDisplayNames,
  useMyPermissions,
  usePinnedMessages,
  useViewerUserId,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  MentionChipTargetsContext,
  useMentionChips,
} from "@repo/hooks/mention-chips";
import {
  can,
  isDirectChannel,
  MESSAGE_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import { withFailureMessage } from "@/lib/chat/use-chat-channel";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { color, radius, size, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { type MenuEntry, MoreMenu } from "../ui/menu";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { useMentionTargets } from "@repo/hooks/use-chat-row-people";
import { requestJump } from "./jump-request";
import { MessageBody, parseMessageBody } from "./message-body";
import { useScreenChannel } from "./screen-channel";

/**
 * A conversation's pinned messages on the phone (#6993, the phone's half of
 * web's `PinnedPane`, R15Messages), pushed over it from its More: each pin
 * as the whole message, newest pin first. A press goes back to the
 * conversation and to the message (`jump-request.ts`). Who can pin also has
 * the pin's own More, with Go to message and Unpin (#7899: a More of Go to
 * message alone would only repeat the press, so nobody else has one), by
 * the shared rule the press-and-hold sheet and the server use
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
      <View style={styles.inset}>
        <ErrorCard
          title={SIDE_PANE_WORDS.pinnedFailed}
          error={pins.error}
          retrying={pins.isFetching}
          onRetry={() => void pins.refetch()}
        />
      </View>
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
          <EmptyLine line={SIDE_PANE_WORDS.noPins} />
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
      refreshable
      header={
        <Header lead="back" backTo={name} title={SIDE_PANE_WORDS.pinned} />
      }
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
 * Unpins one message: the same write the press-and-hold sheet's Unpin
 * makes, then the list is read again. A refusal says the server's reason
 * where chat-core has one (`withFailureMessage`), else web's pinned list's
 * words.
 */
function useUnpin(channelId: string) {
  const ctx = useChatActionContext().ctx;
  const queryClient = useQueryClient();
  const write = (messageId: string, pinned: boolean) => {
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
        return false as const;
      })
      .finally(
        () =>
          void queryClient.invalidateQueries({
            queryKey: ["channels", channelId, "pins"],
          }),
      );
  };
  return (messageId: string) => {
    void write(messageId, false).then((result) => {
      if (result === false) return;
      // The row leaves the list: say so, with the way back.
      toast({
        line: SIDE_PANE_WORDS.unpinned,
        action: {
          label: TOAST_UNDO_WORD,
          onAction: () =>
            void write(messageId, true).then((again) => {
              if (again !== false) toast({ line: SIDE_PANE_WORDS.repinned });
            }),
        },
      });
    });
  };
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
        <Text style={styles.faint}>{formatDay(message.created_at)}</Text>
        <View style={styles.fill} />
        {entries ? (
          <MoreMenu
            size="small"
            label={moreLabel(SIDE_PANE_WORDS.pinOf(author))}
            entries={entries}
          />
        ) : null}
      </View>
      <MessageBody parsed={parsed} style={styles.words} />
      {pinnedDay ? (
        <View style={styles.pinnedOn}>
          <Symbol name="pin" size="small" tint={color.textFaint} />
          <Text numberOfLines={1} style={[styles.faint, styles.shrink]}>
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
  inset: { paddingHorizontal: size.screenInset },
  list: { gap: space[2.5], paddingHorizontal: size.screenInset },
  hidden: {
    ...text("meta"),
    color: color.textFaint,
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
  faint: { ...text("small"), color: color.textFaint },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  words: { ...text("label"), paddingTop: space[1] },
  pinnedOn: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    paddingTop: space[2],
  },
});
