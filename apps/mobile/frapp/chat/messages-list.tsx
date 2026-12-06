import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  channelPreviewLine,
  conversationReadStatus,
  CONVERSATION_READ_STATUS_LABEL,
  NO_MESSAGES_PREVIEW,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import {
  conversationTitle,
  dmChannelIdOf,
  HIDDEN_CONVERSATIONS_LABEL,
  orderConversations,
  otherMemberId,
  resolveAuthorLabel,
  resolveAuthorName,
  sidebarUnreadCounts,
  unreadAnnouncement,
  useChannelLatestMessages,
  useChannels,
  useChannelUnreadCounts,
  useGetOrCreateDm,
  useMemberDisplayNames,
  useSidebarPreferences,
  useViewerUserId,
} from "@repo/hooks";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import {
  CONVERSATION_MENU_WORDS,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { channelPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { ReadCheck } from "./read-check";
import { UnreadDot } from "./unread-marks";

/** A direct conversation, as far as Messages reads it. */
export type ListedConversation = {
  id: string;
  name: string;
  type: string;
  member_ids?: string[] | null;
  hidden?: boolean;
};

/**
 * Messages, the phone's tab of direct conversations (#6981, step 4e of
 * #6851; the phone's half of R6DMs): its title, then the list. A
 * conversation opens pushed over the tab, in the same screen a channel
 * does, with the way back to Messages.
 *
 * The pencil that starts a new message is the next step (#6981's 4e2);
 * until it is built the header has none, as a control that does nothing is
 * never shown.
 */
export function MessagesTab() {
  const open = useShellNav();
  return (
    <Screen header={<Header title={MESSAGES_PAGE_WORDS.title} />}>
      <MessagesList onOpen={(channelId) => open(channelPath(channelId))} />
    </Screen>
  );
}

/**
 * The member's direct conversations, as web's Messages lists them: pinned
 * first, then newest first (`orderConversations`, one rule for both apps),
 * each with its face, its name (`conversationTitle`), its last line
 * (`channelPreviewLine`) and, on your own last message, whether it was read
 * (`ReadCheck`). Something new in one is a dot. A search line narrows the
 * list by name.
 *
 * Conversations the member hid wait folded at the end, under Hidden
 * conversations; opening one reopens it, which brings it back to the list
 * (`spec/behavior/chat/README.md` § Direct Messages). A hidden one's last
 * line isn't read out: only its name.
 */
export function MessagesList({
  onOpen,
}: {
  onOpen: (channelId: string) => void;
}) {
  const query = useChannels();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const latest = useChannelLatestMessages();
  const unread = useChannelUnreadCounts();
  const { pinnedIds } = useSidebarPreferences();
  const [search, setSearch] = useState("");
  const [hiddenFolded, setHiddenFolded] = useState(true);

  const { shown, hidden } = useMemo(() => {
    const direct = (
      Array.isArray(query.data) ? (query.data as ListedConversation[]) : []
    ).filter((channel) => isDirectChannel(channel));
    return {
      shown: direct.filter((channel) => !channel.hidden),
      hidden: direct.filter((channel) => channel.hidden),
    };
  }, [query.data]);

  const latestById = useMemo(
    () =>
      new Map(
        ((latest.data ?? []) as ChannelLatestMessage[]).map((row) => [
          row.channel_id,
          row,
        ]),
      ),
    [latest.data],
  );
  const titleOf = (channel: ListedConversation) =>
    conversationTitle(channel, viewerId, names.byId);
  const ordered = useMemo(
    () =>
      orderConversations(shown, {
        latestAt: (channel) => latestById.get(channel.id)?.created_at,
        title: (channel) => conversationTitle(channel, viewerId, names.byId),
        pinned: (channel) => pinnedIds.has(channel.id),
      }),
    [shown, latestById, viewerId, names.byId, pinnedIds],
  );
  const searching = search.trim().length > 0;
  const matching = searching
    ? ordered.filter((channel) =>
        optionMatchesSearch({ label: titleOf(channel) }, search),
      )
    : ordered;
  const counts = sidebarUnreadCounts({
    data: unread.data,
    isError: unread.isError,
  });

  // Opening a hidden conversation is what brings it back to the list.
  const { mutateAsync: reopenDm, isPending: reopening } = useGetOrCreateDm({
    awaitRefetch: false,
  });
  const reopen = (channel: ListedConversation) => {
    const other = otherMemberId(channel, viewerId);
    if (!other || reopening) return;
    void reopenDm({ member_id: other }).then(
      (dm) => onOpen(dmChannelIdOf(dm) ?? channel.id),
      () => toast({ line: CONVERSATION_MENU_WORDS.reopenFailed }),
    );
  };

  const previewOf = (channel: ListedConversation) => {
    const row = latestById.get(channel.id);
    return row
      ? channelPreviewLine(row, {
          isOneToOne: channel.type === "DM",
          viewerId,
          nameOf: (author) => resolveAuthorName(author, names.nameFor),
          fallbackLabel: (author) =>
            resolveAuthorLabel(author, names.nameFor, null),
        })
      : NO_MESSAGES_PREVIEW;
  };

  const row = (channel: ListedConversation, kept: boolean) => {
    const other =
      channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
    const channelCounts = kept ? undefined : counts?.get(channel.id);
    return (
      <ConversationRow
        key={channel.id}
        title={titleOf(channel)}
        face={{
          src: other ? names.avatarFor(other) : null,
          tint: other ? names.avatarTintFor(other) : null,
        }}
        line={kept ? null : previewOf(channel)}
        status={
          kept
            ? null
            : conversationReadStatus(latestById.get(channel.id), viewerId)
        }
        unread={
          channelCounts && channelCounts.unreadCount > 0
            ? unreadAnnouncement(channelCounts, true)
            : null
        }
        onOpen={() => (kept ? reopen(channel) : onOpen(channel.id))}
      />
    );
  };

  const field = (
    <View style={styles.search}>
      <SearchField
        size="small"
        value={search}
        onChange={setSearch}
        placeholder={MESSAGES_PAGE_WORDS.search}
      />
    </View>
  );

  if (query.data === undefined) {
    return query.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={MESSAGES_PAGE_WORDS.failed}
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </View>
    ) : (
      <Skeleton label={MESSAGES_PAGE_WORDS.loading}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
      </Skeleton>
    );
  }

  if (matching.length === 0 && (searching || hidden.length === 0)) {
    return (
      <View style={styles.list}>
        {shown.length > 0 || hidden.length > 0 ? field : null}
        <EmptyLine
          line={
            searching ? MESSAGES_PAGE_WORDS.noMatch : MESSAGES_PAGE_WORDS.none
          }
        />
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {field}
      {matching.length > 0 ? (
        <Group>{matching.map((channel) => row(channel, false))}</Group>
      ) : null}
      {hidden.length > 0 && !searching ? (
        <View style={styles.section}>
          <SectionHeader
            title={HIDDEN_CONVERSATIONS_LABEL}
            count={hidden.length}
            folded={hiddenFolded}
            onFoldedChange={setHiddenFolded}
          />
          {hiddenFolded ? null : (
            <Group>{hidden.map((channel) => row(channel, true))}</Group>
          )}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One conversation's row: its face, its name, and under it the read check
 * and its last line. Not `Row`, whose meta line is words only: the check
 * sits before the line, as web's row draws it. Unread is the name in bold
 * and a dot at the trailing edge, as a channel's row is.
 */
function ConversationRow({
  title,
  face,
  line,
  status,
  unread,
  onOpen,
}: {
  title: string;
  face: { src: string | null; tint: { fill: string; text: string } | null };
  /** The last line, `null` for a hidden conversation, whose isn't read. */
  line: string | null;
  status: ReturnType<typeof conversationReadStatus>;
  /** What is new in it, in words, `null` when nothing is. */
  unread: string | null;
  onOpen: () => void;
}) {
  const label = [
    title,
    unread,
    status ? CONVERSATION_READ_STATUS_LABEL[status] : null,
    line,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Face name={title} src={face.src} tint={face.tint} size="medium" />
      <View style={styles.words}>
        <Text
          numberOfLines={1}
          style={[styles.title, unread ? styles.titleUnread : null]}
        >
          {emojiText(title, "bodyLarge")}
        </Text>
        {line === null ? null : (
          <View style={styles.lineRow}>
            {status ? <ReadCheck status={status} /> : null}
            <Text
              numberOfLines={1}
              style={[styles.line, unread ? styles.lineUnread : null]}
            >
              {emojiText(line, "meta")}
            </Text>
          </View>
        )}
      </View>
      {unread ? <UnreadDot /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2] },
  section: { gap: space[1] },
  inset: { paddingHorizontal: size.screenInset },
  search: { paddingHorizontal: size.screenInset },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowLarge,
    paddingLeft: size.controlInset,
    paddingRight: size.controlInset,
    paddingVertical: space[1.5],
  },
  pressed: { backgroundColor: color.fillHover },
  words: { flex: 1, gap: space[0.5] },
  title: { ...text("bodyLarge", "regular"), color: color.text },
  titleUnread: { ...text("bodyLarge", "semibold") },
  lineRow: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  line: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  lineUnread: { color: color.text },
});
