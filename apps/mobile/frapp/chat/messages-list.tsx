import { failureLine } from "@repo/hooks/error-copy";
import { Fragment, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  channelPreviewLine,
  conversationReadStatus,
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
  previewNames,
  sidebarUnreadCounts,
  unreadAnnouncement,
  useActiveChapterId,
  useAllChannels,
  useAllLatest,
  useAllUnread,
  useMemberDisplayNames,
  useReopenConversation,
  useSidebarPreferences,
  useViewerUserId,
  useSidebarThreads,
} from "@repo/hooks";
import { useConversationFace } from "@repo/hooks/conversation-face";
import { onFirstTry, useFirstHold } from "@repo/hooks/first-try";
import {
  messagesRows,
  requestsNamed,
  type SentRequest,
  useRequestRows,
  useRequests,
  useRequestsRow,
} from "@repo/hooks/message-requests";
import { useChatTabCounts } from "@repo/hooks/tab-counts";
import { conversationMatches } from "@repo/hooks/shared-conversations";
import {
  CONVERSATION_MENU_WORDS,
  isDirectChannel,
  isOneToOne,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
  REQUESTS_ALL,
  SHELL_WORDS,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { space } from "@repo/theme/phone";
import { ConversationRow } from "@repo/ui/phone/conversation-row";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import {
  channelPath,
  channelPinnedPath,
  requestPath,
  SHELL_PATHS,
} from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { useChannelRowMenus } from "./channel-row-menu";
import { useConversationActions } from "./conversation-menu";
import { RequestsRow } from "./requests-screen";
import { ThreadRows } from "./thread-rows";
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
        onRequest={(requestId) => open(requestPath(requestId))}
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
  const query = useAllChannels();
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const latest = useAllLatest();
  const chapterId = useActiveChapterId();
  // Newest first, so nothing is drawn before all that decides the order is in.
  const coming = useFirstHold(
    query.coming || onFirstTry(latest),
    chapterId ?? "",
  );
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
          isOneToOne: isOneToOne(channel),
          viewerId,
          ...previewNames(names.nameFor),
        })
      : NO_MESSAGES_PREVIEW;
  };
  return { query, coming, ordered, hidden, latestById, titleOf, previewOf };
}

/**
 * The member's direct conversations, as web's Messages lists them: pinned
 * first, then newest first (`orderConversations`, one rule for both apps),
 * each with its face, its name (`conversationTitle`), its last line
 * (`channelPreviewLine`) and, on your own last message, whether it was read
 * (`ReadMark`). Something new in one is a dot. The bar's search narrows the
 * list by name (`conversationMatches`), and Unread to what has something new.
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
 * Requests from other chapters wait behind a row of their own over the list,
 * and one the member sent stands among the conversations by its time. Neither
 * is one, so neither has a menu or is in `useListedConversations`, which gives
 * its rows' ids to what takes a channel. Under Unread the row stands while one
 * of them hasn't been looked at.
 *
 * With nothing here yet, the empty line offers New message (`onNew`).
 */
export function MessagesList({
  search,
  onClearSearch,
  view,
  onOpen,
  onRequest,
  onNew,
}: {
  search: string;
  onClearSearch: () => void;
  view: MessagesView;
  onOpen: (channelId: string) => void;
  /** Opens a request, or the list of them (`REQUESTS_ALL`). */
  onRequest: (requestId: string) => void;
  /** Starts a new message: the empty list's one action. */
  onNew?: () => void;
}) {
  const { query, coming, ordered, hidden, latestById, titleOf, previewOf } =
    useListedConversations();
  const viewerId = useViewerUserId();
  const faceOf = useConversationFace();
  const unread = useAllUnread();
  const { pinnedIds } = useSidebarPreferences();
  const { received, sent } = useRequests();
  const requestRowOf = useRequestRows();
  const waiting = useRequestsRow(search);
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
    coming || query.data === undefined
      ? query
      : onlyUnread && !counts
        ? unread
        : null;
  const matching = searching
    ? ordered.filter((channel) =>
        conversationMatches(channel, titleOf(channel), search),
      )
    : onlyUnread
      ? ordered.filter((channel) => isUnread(channel.id))
      : ordered;
  const rows = messagesRows(
    matching,
    onlyUnread ? [] : requestsNamed(sent, search),
    {
      latestAt: (channel) => latestById.get(channel.id)?.created_at,
      pinned: (channel) => pinnedIds.has(channel.id),
    },
  );
  const requests =
    onlyUnread && received.every(({ opened }) => opened) ? null : waiting;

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
    const channelCounts = kept ? undefined : counts?.get(channel.id);
    return (
      <Fragment key={channel.id}>
        <ConversationRow
          title={titleOf(channel)}
          face={faceOf(channel)}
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
          onPress={() => (kept ? reopen(channel) : onOpen(channel.id))}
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

  const sentRow = (request: SentRequest) => {
    const { id, title, face, line } = requestRowOf(request);
    return (
      <ConversationRow
        key={id}
        title={title}
        face={face}
        line={line}
        status="sent"
        unread={null}
        track="Request row"
        onPress={() => onRequest(id)}
      />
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

  if (searching && rows.length === 0 && !requests) {
    return (
      <NothingFound
        query={search}
        line={MESSAGES_PAGE_WORDS.noMatch}
        onClear={onClearSearch}
      />
    );
  }
  if ([ordered, hidden, received, sent].every((each) => each.length === 0))
    return <EmptyPlace place="messages" onAdd={onNew} />;

  return (
    <View style={styles.list}>
      {requests ? (
        <RequestsRow row={requests} onOpen={() => onRequest(REQUESTS_ALL)} />
      ) : null}
      {rows.length > 0 ? (
        <Group>
          {rows.map((each) =>
            each.kind === "conversation"
              ? row(each.conversation, false)
              : sentRow(each.request),
          )}
        </Group>
      ) : onlyUnread && !requests ? (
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
    report: actions.report,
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

const NO_CATEGORIES: readonly never[] = [];

const styles = StyleSheet.create({
  list: { gap: space[2] },
  section: { gap: space[1] },
});
