import { failureLine } from "@repo/hooks/error-copy";
import {
  Fragment,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  channelPreviewLine,
  conversationReadStatus,
  CONVERSATION_READ_STATUS_LABEL,
  NO_MESSAGES_PREVIEW,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import {
  hasNewMessageDraft,
  subscribeNewMessageDrafts,
} from "@repo/chat-core/first-message";
import {
  conversationTitle,
  countsLookUnread,
  HIDDEN_CONVERSATIONS_LABEL,
  MESSAGES_EMPTY_COPY,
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
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import {
  CONVERSATION_MENU_WORDS,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { color, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { type MenuEntry, useThingMenu } from "../ui/menu";
import { useUi } from "../ui/provider";
import { Group, type SpokenAction } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import { channelPath, channelPinnedPath, SHELL_PATHS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { useChannelRowMenus } from "./channel-row-menu";
import { useConversationActions } from "./conversation-menu";
import { ReadCheck } from "./read-check";
import { ThreadRows } from "./thread-rows";
import { useSwipeToLast } from "./swipe-to-last";
import { UnreadDot } from "../ui/unread-marks";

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
 * The pencil in its header starts a new message (#6989, step 4e2), pushed
 * over the tab as its own screen (`NewMessageScreen`), as iMessage,
 * WhatsApp and Signal open theirs from a pencil atop the list. While a
 * message started earlier is still kept, the pencil wears the chapter's
 * colour and says so (`NEW_MESSAGE_WORDS.draftKept`), as web's does.
 *
 * A swipe left anywhere on the tab brings back the conversation the member
 * last had open, at their place, as the Chat tab's does (#7161,
 * `chat/swipe-to-last.tsx`): the same one, channel or direct, since it is
 * one gesture with one memory. It pauses while the search field has focus,
 * so a drag there moves the caret. A screen reader gets it as each row's
 * "Return to" action.
 */
export function MessagesTab() {
  const open = useShellNav();
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const draftKept = useSyncExternalStore(
    subscribeNewMessageDrafts,
    () => hasNewMessageDraft(viewerId, chapterId),
    () => false,
  );
  const startNew = () => open(SHELL_PATHS.newMessage);
  const { reduceMotion } = useUi();
  const [searchFocused, setSearchFocused] = useState(false);
  const swipe = useSwipeToLast(
    useCallback(
      (channelId: string) =>
        open(
          channelPath(channelId, undefined, {
            resume: true,
            landing: reduceMotion,
          }),
        ),
      [open, reduceMotion],
    ),
    { paused: searchFocused },
  );
  return swipe.area(
    <Screen
      refreshable
      header={
        <Header
          title={MESSAGES_PAGE_WORDS.title}
          action={
            <IconButton
              surface="glass"
              symbol="compose"
              label={
                draftKept ? NEW_MESSAGE_WORDS.draftKept : NEW_MESSAGE_TITLE
              }
              tone={draftKept ? "on" : "plain"}
              onPress={startNew}
            />
          }
        />
      }
    >
      <MessagesList
        onOpen={(channelId) => open(channelPath(channelId))}
        onNew={startNew}
        returnTo={swipe.returnTo}
        onSearchFocus={setSearchFocused}
      />
    </Screen>,
  );
}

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
 * (`ReadCheck`). Something new in one is a dot. A search line narrows the
 * list by name.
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
  onOpen,
  onNew,
  returnTo = null,
  onSearchFocus,
}: {
  onOpen: (channelId: string) => void;
  /** Starts a new message: the empty list's one action. */
  onNew?: () => void;
  /** The tab's swipe, as each row's spoken action (`useSwipeToLast`). */
  returnTo?: SpokenAction | null;
  /** Told when the search field takes or loses focus. */
  onSearchFocus?: (focused: boolean) => void;
}) {
  const { query, ordered, hidden, latestById, titleOf, previewOf } =
    useListedConversations();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const unread = useChannelUnreadCounts();
  const [search, setSearch] = useState("");
  const threadsByChannel = useSidebarThreads();
  const [hiddenFolded, setHiddenFolded] = useState(true);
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

  const router = useRouter();
  const actions = useConversationActions({ titleOf });
  const menus = useChannelRowMenus({
    onOpen,
    // A direct conversation has no category, and no row of a channel's.
    categories: NO_CATEGORIES,
    isUnread: (channelId) => {
      const each = counts?.get(channelId);
      return each ? countsLookUnread(true, each, false) : false;
    },
    // Opens the conversation, with its pinned messages over it.
    pinnedMessages: (channel) => {
      router.push(channelPath(channel.id));
      router.push(channelPinnedPath(channel.id));
    },
    name: actions.name,
    leave: actions.leave,
  });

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
          spoken={returnTo}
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

  const field = (
    <View style={styles.search}>
      <SearchField
        size="base"
        value={search}
        onChange={setSearch}
        placeholder={MESSAGES_PAGE_WORDS.search}
        onFocusChange={onSearchFocus}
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
        {ordered.length > 0 || hidden.length > 0 ? field : null}
        <EmptyLine
          line={
            searching ? MESSAGES_PAGE_WORDS.noMatch : MESSAGES_PAGE_WORDS.none
          }
          action={
            !searching && onNew ? (
              <LinkButton label={MESSAGES_EMPTY_COPY.action} onPress={onNew} />
            ) : undefined
          }
        />
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {field}
      {matching.length > 0 ? (
        <Group look="bare">
          {matching.map((channel) => row(channel, false))}
        </Group>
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
            <Group look="bare">
              {hidden.map((channel) => row(channel, true))}
            </Group>
          )}
        </View>
      ) : null}
      {/* After the list, so the field keeps its place between answers. */}
      {menus.node}
      {actions.node}
    </View>
  );
}

/**
 * One conversation's row: its face, its name, and under it the read check
 * and its last line. Not `Row`, whose meta line is words only: the check
 * sits before the line, as web's row draws it. Unread is the name in bold
 * and a dot at the trailing edge, as a channel's row is.
 *
 * Inside the tab's swipe a slide that started on the row is the swipe's,
 * never a tap (`lib/swipe-claim.ts`), and a screen reader is offered the
 * swipe as the row's `spoken` action, as `Row`'s `spokenActions` do.
 */
function ConversationRow({
  title,
  face,
  line,
  status,
  unread,
  onOpen,
  menu,
  spoken,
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
  spoken: SpokenAction | null;
}) {
  const open = useGuardedBySwipe(onOpen) ?? undefined;
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: title, box });
  // The menu's actions, then the swipe's, as `Row` offers them.
  const spokenActions = [
    ...thing.actions.accessibilityActions,
    ...(spoken ? [{ name: RETURN_TO_ACTION, label: spoken.label }] : []),
  ];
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
        accessibilityActions={
          spokenActions.length > 0 ? spokenActions : undefined
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === RETURN_TO_ACTION) {
            spoken?.onSelect();
          } else {
            thing.actions.onAccessibilityAction(event);
          }
        }}
        onPress={open}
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
      {thing.node}
    </>
  );
}

const NO_CATEGORIES: readonly never[] = [];

/** The row's spoken action that does what the tab's swipe does. */
const RETURN_TO_ACTION = "return-to";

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
    // On the background (a bare `Group`, #7834), the press fills a rounded
    // patch, as a channel's row does.
    borderRadius: radius.control,
  },
  pressed: { backgroundColor: color.fillHover },
  words: { flex: 1, gap: space[0.5] },
  title: { ...text("bodyLarge", "regular"), color: color.text },
  titleUnread: { ...text("bodyLarge", "semibold") },
  lineRow: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  line: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  lineUnread: { color: color.text },
});
