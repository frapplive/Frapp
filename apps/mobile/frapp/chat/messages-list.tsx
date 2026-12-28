import { failureLine } from "@repo/hooks/error-copy";
import { Fragment, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  channelPreviewLine,
  conversationReadStatus,
  CONVERSATION_READ_STATUS_LABEL,
  NO_MESSAGES_PREVIEW,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import { useNewMessageDraftKept } from "@repo/hooks/use-new-message";
import {
  conversationTitle,
  countsLookUnread,
  HIDDEN_CONVERSATIONS_LABEL,
  NEW_MESSAGE_TITLE,
  orderConversations,
  otherMemberId,
  previewNames,
  sidebarUnreadCounts,
  unreadAnnouncement,
  useActiveChapterId,
  useChannelLatestMessages,
  useChannels,
  useChannelUnreadCounts,
  useMemberDisplayNames,
  useReopenConversation,
  useSidebarPreferences,
  useViewerUserId,
  useSidebarThreads,
} from "@repo/hooks";
import { useChatTabCounts } from "@repo/hooks/tab-counts";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import {
  CONVERSATION_MENU_WORDS,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
  SHELL_WORDS,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { color, size, space, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { ReadMark } from "@repo/ui/phone/read-mark";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { channelPath, channelPinnedPath, SHELL_PATHS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { useChannelRowMenus } from "./channel-row-menu";
import { useConversationActions } from "./conversation-menu";
import { ThreadRows } from "./thread-rows";
import { UnreadDot } from "@repo/ui/phone/unread";
import { ViewWord } from "@repo/ui/phone/view-word";

/** A direct conversation, as far as Messages reads it. */
export type ListedConversation = {
  id: string;
  name: string;
  type: string;
  member_ids?: string[] | null;
  hidden?: boolean;
};

/**
 * Messages: the member's direct conversations (#6981), a page Chat's own
 * title opens (#9142). A conversation opens pushed over it, in the same
 * screen a channel does.
 *
 * The bar's button starts a new message (#6989), pushed over the page as its
 * own screen (`NewMessageScreen`). While a message started earlier is still
 * kept, the button says so instead.
 */
export function MessagesScreen() {
  const open = useShellNav();
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const draftKept = useNewMessageDraftKept(viewerId, chapterId);
  const startNew = () => open(SHELL_PATHS.newMessage);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<MessagesView>("everyone");
  const unread = useChatTabCounts().conversations;
  return (
    <Screen
      bar={{
        backTo: SHELL_WORDS.chat,
        main: {
          label: draftKept ? NEW_MESSAGE_WORDS.keepWriting : NEW_MESSAGE_TITLE,
          track: NEW_MESSAGE_TITLE,
          symbol: "compose",
          onPress: startNew,
        },
        search: {
          value: search,
          onChange: setSearch,
          placeholder: MESSAGES_PAGE_WORDS.search,
        },
      }}
      refreshable
      header={
        <Header
          title={MESSAGES_PAGE_WORDS.title}
          picture="mailbox"
          view={
            // A search looks through everyone.
            search.trim() ? undefined : (
              <ViewWord
                label={MESSAGES_PAGE_WORDS.title}
                value={view}
                onChange={setView}
                views={[
                  { value: "everyone", label: MESSAGES_PAGE_WORDS.everyone },
                  {
                    value: "unread",
                    label: MESSAGES_PAGE_WORDS.unread,
                    count: unread > 0 ? unread : undefined,
                  },
                ]}
              />
            )
          }
        />
      }
    >
      <MessagesList
        search={search}
        onClearSearch={() => setSearch("")}
        view={view}
        onOpen={(channelId) => open(channelPath(channelId))}
        onNew={startNew}
      />
    </Screen>
  );
}

type MessagesView = "everyone" | "unread";

/**
 * The member's direct conversations as Messages lists them: the ones shown,
 * pinned first then newest first (`orderConversations`, one rule for both
 * apps), the hidden ones apart, and each one's name and last line as its
 * row says them. One read for the list and for New message's "A
 * conversation you already have" (#6989).
 */
export function useListedConversations() {
  const query = useChannels();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const latest = useChannelLatestMessages();
  const { pinnedIds } = useSidebarPreferences();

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
  const ordered = useMemo(
    () =>
      orderConversations(shown, {
        latestAt: (channel) => latestById.get(channel.id)?.created_at,
        title: (channel) => conversationTitle(channel, viewerId, names.byId),
        pinned: (channel) => pinnedIds.has(channel.id),
      }),
    [shown, latestById, viewerId, names.byId, pinnedIds],
  );
  const titleOf = (channel: ListedConversation) =>
    conversationTitle(channel, viewerId, names.byId);
  const previewOf = (channel: ListedConversation) => {
    const row = latestById.get(channel.id);
    return row
      ? channelPreviewLine(row, {
          isOneToOne: channel.type === "DM",
          viewerId,
          ...previewNames(names.nameFor),
        })
      : NO_MESSAGES_PREVIEW;
  };
  return { query, ordered, hidden, latestById, titleOf, previewOf };
}

/**
 * The member's direct conversations, as web's Messages lists them: pinned
 * first, then newest first (`orderConversations`, one rule for both apps),
 * each with its face, its name (`conversationTitle`), its last line
 * (`channelPreviewLine`) and, on your own last message, whether it was read
 * (`ReadMark`). Something new in one is a dot. The bar's search narrows the
 * list by name, and Unread to what has something new.
 *
 * Conversations the member hid wait folded at the end, under Hidden
 * conversations; opening one reopens it, which brings it back to the list
 * (`spec/behavior/chat/README.md` § Direct Messages). A hidden one's last
 * line isn't read out: only its name.
 *
 * A long press on a conversation's row opens its own menu (#7899), the rows
 * and order of web's right click on Messages (`useChannelRowMenus`, over
 * the shared `useChannelRowMenuModel`; web: `apps/web/frapp/chat/chat-pages.tsx`):
 * a group's name, Notifications (its levels and Mute for a while, in a
 * sheet), Pinned messages (the conversation, with them over it), Mark as
 * read while something is new, Pin to the top, Copy link, then, behind a
 * line, Hide for a one-to-one or Leave for a group, each asked first
 * (`useConversationActions`). A hidden one's row only reopens it.
 *
 * With no conversation yet, the empty line offers New message (`onNew`).
 */
export function MessagesList({
  search,
  onClearSearch,
  view,
  onOpen,
  onNew,
}: {
  search: string;
  onClearSearch: () => void;
  view: MessagesView;
  onOpen: (channelId: string) => void;
  /** Starts a new message: the empty list's one action. */
  onNew?: () => void;
}) {
  const { query, ordered, hidden, latestById, titleOf, previewOf } =
    useListedConversations();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const unread = useChannelUnreadCounts();
  const threadsByChannel = useSidebarThreads();
  const [hiddenFolded, setHiddenFolded] = useState(true);
  const searching = search.trim().length > 0;
  const counts = sidebarUnreadCounts({
    data: unread.data,
    isError: unread.isError,
  });
  const isUnread = (channelId: string) => {
    const each = counts?.get(channelId);
    return each ? countsLookUnread(true, each, false) : false;
  };
  const onlyUnread = !searching && view === "unread";
  // What is unread isn't known yet, or couldn't be read.
  const missing =
    query.data === undefined ? query : onlyUnread && !counts ? unread : null;
  const matching = searching
    ? ordered.filter((channel) =>
        optionMatchesSearch({ label: titleOf(channel) }, search),
      )
    : onlyUnread
      ? ordered.filter((channel) => isUnread(channel.id))
      : ordered;

  const menus = useConversationMenus({ onOpen, titleOf, isUnread });

  // Opening a hidden conversation is what brings it back to the list.
  const reopen = useReopenConversation(viewerId, {
    onOpen,
    onFailed: (error) =>
      errorToast({
        line: failureLine(error, CONVERSATION_MENU_WORDS.reopenFailed),
        track: "messages-list: reopen failed",
      }),
  });

  const row = (channel: ListedConversation, kept: boolean) => {
    const other =
      channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
    const channelCounts = kept ? undefined : counts?.get(channel.id);
    return (
      <Fragment key={channel.id}>
        <ConversationRow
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
          menu={kept ? undefined : menus.entriesFor(channel)}
        />
        {/* A group's active threads sit under it, as a channel's do on chat
          home (#5300); a search lists conversations only. */}
        {kept || searching ? null : (
          <ThreadRows
            threads={threadsByChannel.get(channel.id)}
            channelLabel={titleOf(channel)}
            lead="face"
          />
        )}
      </Fragment>
    );
  };

  if (missing) {
    return missing.isError ? (
      <ErrorCard
        title={MESSAGES_PAGE_WORDS.failed}
        error={missing.error}
        retrying={missing.isFetching}
        onRetry={() => void missing.refetch()}
      />
    ) : (
      <Skeleton label={MESSAGES_PAGE_WORDS.loading}>
        <Group>
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" />
        </Group>
      </Skeleton>
    );
  }

  if (searching && matching.length === 0) {
    return (
      <NothingFound
        query={search}
        line={MESSAGES_PAGE_WORDS.noMatch}
        onClear={onClearSearch}
      />
    );
  }
  if (ordered.length === 0 && hidden.length === 0)
    return <EmptyPlace place="messages" onAdd={onNew} />;

  return (
    <View style={styles.list}>
      {matching.length > 0 ? (
        <Group>{matching.map((channel) => row(channel, false))}</Group>
      ) : onlyUnread ? (
        <EmptyLine line={MESSAGES_PAGE_WORDS.noneUnread} />
      ) : null}
      {hidden.length > 0 && !searching && !onlyUnread ? (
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
      {menus.node}
    </View>
  );
}

/**
 * A conversation's own menu, for Messages and for the faces atop Chat:
 * `entriesFor` a conversation, and the `node` its sheets are drawn in.
 */
export function useConversationMenus({
  onOpen,
  titleOf,
  isUnread,
}: {
  onOpen: (channelId: string) => void;
  titleOf: (channel: ListedConversation) => string;
  isUnread: (channelId: string) => boolean;
}) {
  const router = useRouter();
  const actions = useConversationActions({ titleOf });
  const menus = useChannelRowMenus({
    onOpen,
    // A direct conversation has no category, and no row of a channel's.
    categories: NO_CATEGORIES,
    isUnread,
    // Opens the conversation, with its pinned messages over it.
    pinnedMessages: (channel) => {
      router.push(channelPath(channel.id));
      router.push(channelPinnedPath(channel.id));
    },
    name: actions.name,
    leave: actions.leave,
  });
  return {
    entriesFor: menus.entriesFor,
    node: (
      <>
        {menus.node}
        {actions.node}
      </>
    ),
  };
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
  menu,
}: {
  title: string;
  face: { src: string | null; tint: { fill: string; text: string } | null };
  /** The last line, `null` for a hidden conversation, whose isn't read. */
  line: string | null;
  status: ReturnType<typeof conversationReadStatus>;
  /** What is new in it, in words, `null` when nothing is. */
  unread: string | null;
  onOpen: () => void;
  /** Its own menu, on a long press (#7899). */
  menu?: readonly MenuEntry[];
}) {
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: title, box });
  const label = [
    title,
    unread,
    status ? CONVERSATION_READ_STATUS_LABEL[status] : null,
    line,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <>
      <Pressable
        ref={box}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...thing.actions}
        onPress={onOpen}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.row,
          (pressed || thing.isOpen) && styles.pressed,
        ]}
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
              {status ? <ReadMark status={status} /> : null}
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
      {thing.node}
    </>
  );
}

const NO_CATEGORIES: readonly never[] = [];

const styles = StyleSheet.create({
  list: { gap: space[2] },
  section: { gap: space[1] },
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
