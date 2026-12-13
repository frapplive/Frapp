import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { syncLockedChannels, type ChatDensity } from "@repo/chat-core/density";
import { useChannels } from "@repo/hooks";
import { CHANNEL_LIST_WORDS, CHANNEL_VIEW_WORDS } from "@repo/validation";
import { color, size } from "../theme";
import { Wash } from "../ui/wash";
import { EmptyLine, ErrorCard } from "../ui/states";
import { ConversationSkeleton } from "./conversation-skeleton";

/*
 * What the phone's chat screens share (#6851, #6979): the open channel's row
 * from the channel list, and a conversation's frame. Kept apart from the
 * channel screen so a screen pushed over it (Members) reads the channel
 * without pulling in its realtime and outbox.
 */

/** What the phone's chat screens read of a channel from the channel list. */
export type ScreenChannel = {
  id: string;
  name: string;
  type: string;
  /** What a channel's details say of it (#7038), as web's `ChatChannel`. */
  description?: string | null;
  category_id?: string | null;
  created_by?: string | null;
  created_at?: string;
  /** Who may read it and post in it; `null` is everyone. */
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
  can_post?: boolean;
  /** What an officer changes from its details (#7833). */
  is_default?: boolean;
  activity_excluded?: boolean;
  default_notification_level?: "all" | "mentions" | "off" | null;
  is_read_only?: boolean;
  is_audit_log?: boolean;
  archived_at?: string | null;
  /** Always formal (#3787): everyone sees it in Cozy. */
  display_locked?: boolean | null;
  /** A direct conversation's people, which name it. */
  member_ids?: string[] | null;
  /** A direct conversation the member hid from Messages. */
  hidden?: boolean;
};

/**
 * The open channel's row in the channel list, which says what the member may
 * do there, and the list's read, for its loading and failed states. Copies
 * which channels are Always formal into the shared store, for the density
 * every row reads (`resolveChannelDensity`), as today's chat does from its
 * own list.
 */
export function useScreenChannel(channelId: string) {
  const channels = useChannels();
  const channel = useMemo(
    () =>
      ((channels.data ?? []) as ScreenChannel[]).find(
        (entry) => entry.id === channelId,
      ) ?? null,
    [channels.data, channelId],
  );
  useEffect(() => {
    if (channels.data) syncLockedChannels(channels.data as ScreenChannel[]);
  }, [channels.data]);
  return { channel, channels };
}

/**
 * Where the channel would be: the list loading, failing, or without it.
 *
 * A list that lacks the channel may only be older than it (a conversation
 * New message just started, #6989; a channel the member was just added to),
 * so the list is read again once before anything is called gone, as web's
 * `conversationState` does ("checking"). Until that read answers, this
 * waits.
 */
export function ChannelMissing({
  channels,
}: {
  channels: ReturnType<typeof useChannels>;
}) {
  const loaded = channels.data !== undefined;
  const { refetch } = channels;
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!loaded || checked) return;
    let live = true;
    void Promise.resolve(refetch()).finally(() => {
      if (live) setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [loaded, checked, refetch]);
  if (loaded && !checked) return <Waiting />;
  return channels.data === undefined ? (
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
  );
}

/**
 * A conversation's screen: the ground and the wash, the header inside the
 * safe area, then the conversation filling the rest. Not `Screen`, whose
 * content is one scroll view: a conversation is its own inverted list with
 * the composer at its foot.
 */
export function ConversationFrame({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <Wash />
      <View style={{ paddingTop: insets.top }}>{header}</View>
      {children}
    </View>
  );
}

/**
 * A conversation while it loads: the message area, filled from the bottom,
 * in the channel's density once the channel is known.
 */
export function Waiting({ density }: { density?: ChatDensity } = {}) {
  return <ConversationSkeleton density={density} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  inset: { paddingHorizontal: size.screenInset },
});
