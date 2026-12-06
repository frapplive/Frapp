import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import {
  FORMAL_CHAT_DENSITY,
  syncLockedChannels,
} from "@repo/chat-core/density";
import { decorateThread } from "@repo/chat-core/grouping";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  conversationTitle,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useChannelMembers,
  useChannels,
  useChapterRoster,
  useConversationOpenMark,
  useConversationReadCursor,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
  useMentionRoles,
  useViewerUserId,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import {
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
  SYSTEM_SENDER_ID,
} from "@repo/validation";
import { postRefusalHint, selectPostCapability } from "@/lib/chat/channel-list";
import { type StackRoute, screenBelowName } from "@/lib/back-target";
import { useChatDensity } from "@/lib/chat/chat-density";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import type { TabKey } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Wash } from "../ui/wash";
import { ChatBackground, useConversationBackground } from "./chat-background";
import { Composer } from "./composer";
import { useConversationMenu } from "./conversation-menu";
import type { RowKit } from "./message-row";
import { OverBackgroundContext } from "./over-background";
import { Timeline } from "./timeline";

type ScreenChannel = {
  id: string;
  name: string;
  type: string;
  can_post?: boolean;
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
 * One channel on the phone (#6851, the phone's half of R6Chat), pushed over
 * the Chat tab with the way back to the list: the channel's name, its
 * messages, and the composer at the foot, which rises with the keyboard.
 *
 * Everything under it is today's chat, not a copy of it: the open channel's
 * messages, realtime and outbox (`useChatChannel`), the block list, and the
 * read cursor and "New" line (`useConversationReadCursor`, one hook with
 * web's new chat). The screen stays mounted under one pushed over it, so
 * the read cursor and the connection follow its focus, not its mount: it is
 * the viewed channel, and its connection is the app-wide pill's, only while
 * it is the screen in front (realtime-resilience rule 5). A channel the
 * member can no longer read says so in place of its messages and composer
 * (rule 8, as today's thread does).
 *
 * The channel's background, or the chapter's, sits behind the messages
 * only, never the header or the composer (`ChatBackground`; Paul's pick of
 * 2026-12-03 on #6450 keeps today's backgrounds in the new look).
 *
 * A direct conversation opens here too, pushed over Messages (#6981): its
 * name is the one Messages shows (`conversationTitle`), its way back is to
 * Messages, and its header has the conversation's own three dots
 * (`useConversationMenu`).
 */
export function ChannelScreen({ channelId }: { channelId: string }) {
  const channels = useChannels();
  const channel = useMemo(
    () =>
      ((channels.data ?? []) as ScreenChannel[]).find(
        (entry) => entry.id === channelId,
      ) ?? null,
    [channels.data, channelId],
  );
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const direct = channel !== null && isDirectChannel(channel);
  // A direct conversation goes by the name Messages shows it by.
  const backTo = useBackTo(direct);
  const name = channel
    ? direct
      ? conversationTitle(channel, viewerId, byId)
      : channel.name
    : "";
  // A direct conversation's own three dots; a channel has none here.
  const menu = useConversationMenu(
    channel && direct ? { ...channel, title: name } : null,
  );
  // Which channels are Always formal, for the density every row reads
  // (`resolveChannelDensity`). Today's chat copies them from its own list.
  useEffect(() => {
    if (channels.data) syncLockedChannels(channels.data as ScreenChannel[]);
  }, [channels.data]);
  return (
    <ConversationFrame
      header={
        <Header
          lead="back"
          backTo={backTo}
          title={name}
          thing={name || undefined}
          more={menu.entries}
        />
      }
    >
      {menu.node}
      {channel ? (
        <Conversation
          key={channel.id}
          channel={channel}
          title={name}
          direct={direct}
        />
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
    </ConversationFrame>
  );
}

/**
 * What the way back names: the tab under this screen, read off the stack,
 * since a link tapped in a message replaces the conversation in front and
 * can open a direct one over Chat or a channel over Messages. Chat's list is
 * "Channels" and Messages' is "Messages"; any other screen under it is
 * plain "Back". With no stack to read (a spec), the tab its kind opens
 * from.
 */
function useBackTo(direct: boolean): string | undefined {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const fromKind = direct ? MESSAGES_PAGE_WORDS.title : CHANNEL_LIST_WORDS.list;
  if (!navigation || !route) return fromKind;
  const state = navigation.getState() as
    { type?: string; routes: readonly StackRoute[] } | undefined;
  if (!state || state.type !== "stack") return fromKind;
  const below = screenBelowName(state.routes, route.key);
  // The tabs' route names are their keys in `places.ts`.
  const tab = below as TabKey | null;
  if (tab === "messages") return MESSAGES_PAGE_WORDS.title;
  if (tab === "chat") return CHANNEL_LIST_WORDS.list;
  return undefined;
}

/**
 * A conversation's screen: the ground and the wash, the header inside the
 * safe area, then the conversation filling the rest. Not `Screen`, whose
 * content is one scroll view: a conversation is its own inverted list with
 * the composer at its foot.
 */
function ConversationFrame({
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

function Waiting() {
  return (
    <Skeleton label={CHANNEL_VIEW_WORDS.loading}>
      <SkeletonRow />
      <SkeletonRow width="long" />
      <SkeletonRow />
    </Skeleton>
  );
}

function Conversation({
  channel,
  title,
  direct,
}: {
  channel: ScreenChannel;
  /** Its name: a channel's own, or a direct conversation's as Messages shows it. */
  title: string;
  direct: boolean;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const chat = useChatChannel(channel.id);
  const viewerId = chat.viewerId;
  const {
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    isPending: namesPending,
  } = useMemberDisplayNames();
  const {
    retry,
    discard,
    react,
    unreact,
    act: answer,
    reactionError,
    clearReactionError,
    actionError,
    clearActionError,
  } = chat;
  // Who can read the conversation, for a poll's "24 of 47 voted": a
  // channel's readers, a direct conversation's own people, as on web.
  const members = useChannelMembers(channel.id, { enabled: !direct });
  const memberCount = direct
    ? (channel.member_ids?.length ?? null)
    : members.data
      ? (members.data as unknown[]).length
      : null;

  // A reaction the server refused is already rolled back by chat-core; say
  // so once, then clear it so the next refusal is heard too.
  useEffect(() => {
    if (!reactionError) return;
    toast({ line: reactionError });
    clearReactionError();
  }, [reactionError, clearReactionError]);

  // A vote the server refused is drawn nowhere else (a vote isn't drawn
  // ahead of the server, and the phone gives chat-core no toast): say so
  // once, then clear it, as the reaction's refusal is.
  useEffect(() => {
    if (!actionError) return;
    toast({ line: actionError });
    clearActionError();
  }, [actionError, clearActionError]);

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
    focused,
  );
  const mark = useConversationOpenMark(channel.id, stamped);

  const { thread, blockState } = useThreadBlockList(chat.messages, viewerId);
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);

  // The Holiday season's flair (#6149), read once here for every row. Not
  // until the chapter's names have loaded, as in today's chat: a hat beside
  // a name that is about to change belongs to nobody.
  const flairOn = useHolidayFlair() && !namesPending;
  const candles = useHanukkahCandles();

  // This phone's pick, the channel's own, or Cozy when it is Always formal.
  // The channel's own flag is read here too, so its first frame is already
  // formal before the locks are copied into the shared store.
  const picked = useChatDensity(channel.id);
  const density = channel.display_locked ? FORMAL_CHAT_DENSITY : picked;

  const capability = selectPostCapability(channel);
  const refusal = capability.isAuditLog
    ? AUDIT_LOG_COMPOSER_NOTE
    : postRefusalHint(capability);
  // As on web: where the member can't post they can't react either.
  const canReact = !refusal;

  // What sits behind the messages. A task's pill and code paint an opaque
  // fill over it (`OverBackgroundContext` says why).
  const background = useConversationBackground(channel.id);

  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      density,
      authorOf: (message: ChatMessage) => ({
        name: resolveAuthorLabel(message, nameFor, null),
        src: resolveAuthorAvatar(message, avatarFor, undefined),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
        roleColor: message.sender_id ? roleColorFor(message.sender_id) : null,
        // A post the system wrote gets none, as in today's chat.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      flair: { on: flairOn, candles },
      canReact,
      blockState,
      // As web's: a chip joins or leaves a reaction already there, and isn't
      // counted toward the member's frequent emoji (only a pick from the
      // quick row or the picker is, `frapp-ui.md` § Emoji picker).
      toggleReaction: (message, emoji) => {
        const reactors = message.reactions[reactionActionType(emoji)] ?? [];
        const mine = !!viewerId && reactors.includes(viewerId);
        void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
      },
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => void discard(message.client_message_id),
      nameOf: (userId) =>
        resolveAuthorLabel({ sender_id: userId }, nameFor, null),
      // Nothing in the audit log is answered (the server refuses it too).
      act: capability.isAuditLog
        ? null
        : (message, actionType, payload) =>
            void answer(message.id, actionType, payload),
      memberCount,
    }),
    [
      viewerId,
      density,
      nameFor,
      avatarFor,
      avatarTintFor,
      roleColorFor,
      flairOn,
      candles,
      canReact,
      blockState,
      react,
      unreact,
      retry,
      discard,
      capability.isAuditLog,
      answer,
      memberCount,
    ],
  );

  // Who the conversation's `@` words could have addressed, which a row's
  // chips are read against (`useMentionChips`): the chapter's names and its
  // roles, chapter-wide, since a message's names are resolved chapter-wide.
  // The roster is the read `useMemberDisplayNames` already makes.
  const mentionRoster = useChapterRoster().data;
  const mentionRoles = useMentionRoles().data;
  const mentionTargets = useMemo(
    () => ({
      members: mentionRoster,
      roleNames: mentionRoles?.map((role) => role.name),
    }),
    [mentionRoster, mentionRoles],
  );

  const { loadOlder: pageOlder } = chat;
  const loadOlder = useCallback(() => void pageOlder(), [pageOlder]);

  // A loaded window whose every message was deleted draws no rows, so no
  // list is there to reach its end and ask for older ones: ask here, page by
  // page, until a message to draw arrives or the history runs out, as
  // today's thread does.
  const onlyDeletedLoaded =
    rows.length === 0 && thread.heldCount === 0 && chat.messages.length > 0;
  const pagingOn =
    onlyDeletedLoaded &&
    chat.hasOlder &&
    !chat.isLoadingOlder &&
    !chat.olderError;
  useEffect(() => {
    if (pagingOn) loadOlder();
  }, [pagingOn, loadOlder]);

  // Each send takes the list to the newest first (`Timeline`'s `follow`).
  const [follow, setFollow] = useState(0);
  const { send, draft } = chat;
  const sendDraft = useCallback(() => {
    setFollow((count) => count + 1);
    void send(draft);
  }, [send, draft]);

  if (chat.unavailable) {
    return (
      <View style={styles.unavailable} accessibilityRole="alert">
        <Text style={styles.unavailableTitle}>{CHANNEL_UNAVAILABLE_TITLE}</Text>
        <Text style={styles.unavailableBody}>{CHANNEL_UNAVAILABLE_BODY}</Text>
      </View>
    );
  }

  const body =
    rows.length === 0 && thread.heldCount === 0 ? (
      chat.loadError ? (
        <View style={styles.inset}>
          <ErrorCard
            title={CHANNEL_VIEW_WORDS.failed}
            error={chat.loadError}
            retrying={chat.isReloading}
            onRetry={chat.reload}
          />
        </View>
      ) : chat.isLoading ||
        pagingOn ||
        (onlyDeletedLoaded && chat.isLoadingOlder) ? (
        <Waiting />
      ) : (
        <View style={styles.fill}>
          <EmptyLine line={CHANNEL_VIEW_WORDS.empty} />
        </View>
      )
    ) : (
      <MentionChipTargetsContext.Provider value={mentionTargets}>
        <Timeline
          channelId={channel.id}
          name={title}
          rows={rows}
          heldCount={thread.heldCount}
          kit={kit}
          mark={mark}
          onMarkRead={markRead}
          // Whether the loaded window reaches the read cursor is read off every
          // loaded message: a deleted one isn't drawn, but it still proves the
          // window reaches back that far.
          hasOlder={chat.hasOlder}
          olderMayHoldCursor={
            chat.hasOlder && !loadedReachesCursor(chat.messages, mark)
          }
          isLoadingOlder={chat.isLoadingOlder}
          olderError={chat.olderError}
          loadOlder={loadOlder}
          follow={follow}
        />
      </MentionChipTargetsContext.Provider>
    );

  return (
    <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
      <View style={styles.fill}>
        <ChatBackground background={background} />
        <OverBackgroundContext.Provider value={background !== null}>
          {body}
        </OverBackgroundContext.Provider>
      </View>
      <View style={{ paddingBottom: insets.bottom }}>
        {refusal ? (
          <Text style={styles.refusal}>{refusal}</Text>
        ) : (
          <Composer
            placeholder={
              direct
                ? COMPOSER_WORDS.personPlaceholder(title)
                : COMPOSER_WORDS.channelPlaceholder(title)
            }
            draft={chat.draft}
            onDraft={chat.setDraft}
            onSend={sendDraft}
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
  unavailable: {
    flex: 1,
    justifyContent: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
  },
  unavailableTitle: {
    ...text("title"),
    color: color.text,
    textAlign: "center",
  },
  unavailableBody: {
    ...text("body"),
    color: color.textMuted,
    textAlign: "center",
  },
  refusal: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
    paddingHorizontal: size.screenInset,
    paddingVertical: space[3],
  },
});
