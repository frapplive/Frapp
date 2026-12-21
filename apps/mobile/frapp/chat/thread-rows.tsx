import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { MemberThread } from "@repo/hooks";
import {
  sidebarThreadRowLabel,
  sidebarThreadTitle,
} from "@repo/chat-core/threads";
import type { RawChatMessage } from "@repo/chat-core/types";
import { CHANNEL_LIST_WORDS } from "@repo/validation";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { openArrival } from "@/lib/notifications/open-arrival";
import { color, radius, size, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { pressTag } from "../ui/press-name";
import { channelPath, threadPath } from "../shell/places";
import { UnreadDot } from "../ui/unread-marks";

/**
 * One indented row under a parent row in the chat list: a curved line from the
 * parent's mark into this row, continuing down to the next row unless `last`
 * is true. Shared by channel threads (`ThreadRows`) and Frapp Intelligence
 * threads (`AskChatRows`, #8548).
 */
export function IndentedRow({
  lead = "channel",
  last,
  label,
  track,
  testID = "thread-row",
  unread = false,
  muted = false,
  trailing,
  onOpen,
  children,
}: {
  lead?: "channel" | "face";
  last: boolean;
  label: string;
  /** Fixed PostHog press name when the row's label is private (e.g. FI thread title). */
  track?: string;
  testID?: string;
  unread?: boolean;
  muted?: boolean;
  trailing?: ReactNode;
  onOpen: () => void;
  children: ReactNode;
}) {
  // Inside chat home's swipe, a slide that started on the row is the
  // swipe's, never a tap (`lib/swipe-claim.ts`), as a channel row's is.
  const open = useGuardedBySwipe(onOpen) ?? undefined;
  const line = lead === "face" ? styles.lineFace : styles.lineChannel;
  const indent = lead === "face" ? styles.rowFace : styles.rowChannel;
  return (
    <Pressable
      {...(track ? pressTag(track) : undefined)}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={open}
      style={({ pressed }) => [styles.row, indent, pressed && styles.pressed]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.elbow, line]}
      />
      {last ? null : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={[styles.trunk, line]}
        />
      )}
      <Text
        numberOfLines={1}
        style={[
          styles.title,
          unread ? styles.titleUnread : muted ? styles.titleMuted : null,
        ]}
      >
        {children}
      </Text>
      {trailing}
    </Pressable>
  );
}

/**
 * A conversation's active threads, indented under its row on chat home and
 * on Messages (#5277, #5300; Paul, 2026-12-17: "threads show up like they
 * do in discord"), web's `ThreadRows` in the phone's sizes: a line from the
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
 * `lead` is where the line drops from: the middle of a channel's `#`, or of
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
      {threads.map((thread, index) => (
        <ThreadRow
          key={thread.thread_root_id}
          thread={thread}
          channelLabel={channelLabel}
          lead={lead}
          last={index === threads.length - 1}
          onOpen={() =>
            openArrival(router, {
              path: threadPath(thread.channel_id, thread.thread_root_id),
              under: channelPath(thread.channel_id),
            })
          }
        />
      ))}
    </View>
  );
}

function ThreadRow({
  thread,
  channelLabel,
  lead,
  last,
  onOpen,
}: {
  thread: MemberThread;
  channelLabel: string;
  lead: "channel" | "face";
  last: boolean;
  onOpen: () => void;
}) {
  const title = sidebarThreadTitle(thread.root as unknown as RawChatMessage);
  const unread = thread.unread_count > 0;
  const muted = thread.state === "muted";
  return (
    <IndentedRow
      lead={lead}
      last={last}
      label={sidebarThreadRowLabel({
        rootText: title,
        channelLabel,
        muted,
        unreadCount: thread.unread_count,
      })}
      unread={unread}
      muted={muted}
      trailing={unread ? <UnreadDot /> : undefined}
      onOpen={onOpen}
    >
      {emojiText(title, "body")}
    </IndentedRow>
  );
}

// Where the line drops from: the middle of the row's mark above it.
const CHANNEL_MARK_MIDDLE = size.controlInset + size.iconSmall / 2;
const FACE_MIDDLE = size.controlInset + size.faceMedium / 2;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingRight: size.controlInset,
    borderRadius: radius.control,
  },
  // The words start a step in from where the line curves in.
  rowChannel: { paddingLeft: CHANNEL_MARK_MIDDLE + space[6] },
  rowFace: { paddingLeft: FACE_MIDDLE + space[6] },
  pressed: { backgroundColor: color.fillHover },
  lineChannel: { left: CHANNEL_MARK_MIDDLE },
  lineFace: { left: FACE_MIDDLE },
  // From the row above down to the row's middle, then curving right.
  elbow: {
    position: "absolute",
    top: 0,
    height: "50%",
    width: space[4],
    borderLeftWidth: StyleSheet.hairlineWidth * 2,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomLeftRadius: radius.chip,
    borderColor: color.lineStrong,
  },
  // On every row but the last, the line carries on to the next thread.
  trunk: {
    position: "absolute",
    top: "50%",
    bottom: 0,
    borderLeftWidth: StyleSheet.hairlineWidth * 2,
    borderColor: color.lineStrong,
  },
  title: { ...text("body", "regular"), color: color.textMuted, flex: 1 },
  titleUnread: { ...text("body", "bold"), color: color.text },
  titleMuted: { color: color.textFaint },
});
