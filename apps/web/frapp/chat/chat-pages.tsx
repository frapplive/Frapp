"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import {
  channelPreviewLine,
  conversationReadStatus,
  NO_MESSAGES_PREVIEW,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import {
  conversationTitle,
  HIDDEN_CONVERSATIONS_LABEL,
  landingChannelId,
  lastChannelLandingId,
  NEW_MESSAGE_TITLE,
  orderConversations,
  previewNames,
  sidebarUnreadCounts,
  unreadAnnouncement,
  useActiveChapterId,
  useFrappClientIfAny,
  useMemberDisplayNames,
  useReopenConversation,
  useSidebarPreferences,
  type ChapterCategoryRow,
  useSidebarThreads,
} from "@repo/hooks";
import { onFirstTry, useFirstHold } from "@repo/hooks/first-try";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useWaitingBackground } from "@repo/hooks/kept-chat-backgrounds";
import { useKeptView } from "@repo/hooks/kept-view";
import { useConversationFace } from "@repo/hooks/conversation-face";
import {
  messagesRows,
  requestsNamed,
  useRequestRows,
  useRequestsRow,
} from "@repo/hooks/message-requests";
import {
  conversationMatches,
  isOutsideRow,
  useAllChannels,
  useAllLatest,
  useAllUnread,
  useSharedConversations,
} from "@repo/hooks/shared-conversations";
import { requestsIn } from "@repo/hooks/shared-conversations-cache";
import {
  BETWEEN_WORDS,
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  CONVERSATION_MENU_WORDS,
  isBetweenChapters,
  isDirectChannel,
  isOneToOne,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
  ONE_SHOT_ADDRESS_PARAMS,
  OTHER_CHAPTERS_ALL,
  REQUESTS_ALL,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import {
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
  type ChatView,
} from "@/lib/chat/chat-links";
import { readLastChannel, writeLastChannel } from "@/lib/chat/last-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import {
  CHANNEL_PARAM,
  chatAddress,
  requestAddress,
  CONVERSATION_PATHS,
  useGoToConversation,
  useOpenPane,
  useOverAPage,
} from "../shell/open-channel";
import { useChannelRowMenus } from "../shell/channel-menu";
import { listsThread, ThreadRows } from "../shell/thread-rows";
import { shellPageFor } from "../shell/pages";
import { wasStoodAt } from "../shell/screen-history";
import { partsOf } from "../shell/opens-as";
import { useAddress } from "../shell/use-address";
import { warmsAddress } from "../shell/warms-address";
import { ConversationRow } from "@repo/ui/web/conversation-row";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { SectionHeader } from "@repo/ui/web/section-header";
import { errorToast } from "@repo/ui/web/toast";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { ConversationFrame } from "./conversation-frame";
import { Conversation } from "./conversation";
import { useNewMessageDraftKept } from "@repo/hooks/use-new-message";
import { MessagesListSkeleton } from "./messages-frame";
import { NewMessagePane } from "./new-message-pane";
import { OtherChaptersPane } from "./other-chapters";
import {
  isCandidateChannelId,
  prefetchConversationMessages,
} from "./prefetch-conversation";
import { RequestPane } from "./request-pane";
import {
  LIST_CLASS,
  PickRequest,
  RequestRow,
  RequestsPane,
  RequestsRow,
  useListFocus,
} from "./requests-pane";
import { withMessage, withThread } from "./side-pane";
import { useRoomBeside } from "./use-room-beside";
import { usePathname, useSearchParams } from "@repo/ui/web/page-move";

/**
 * Chat (R6Chat): the channel the address names, `/chat?channel=<id>`, so
 * Back, a reload and a shared link come back to it. With none named it
 * opens where today's chat lands (the channel last open, then the
 * chapter's default) and writes that into the address. A direct
 * conversation named here moves on to Messages, as today's does.
 *
 * Opened over another page (`useOverAPage`) it is the conversation the
 * address names and nothing else, of either kind.
 */
export function ChatPage() {
  const { channels, query } = useOpenableChannels();
  const listed = useMemo(
    () => channels.filter((channel) => !isDirectChannel(channel)),
    [channels],
  );
  const state = useNamedConversation(
    "channels",
    useSearchParams().get(CHANNEL_PARAM),
    listed,
    channels,
    query,
  );
  if ((query.isError && channels.length === 0) || state.kind === "failed") {
    return <ListFailed query={query} />;
  }
  if (state.kind === "open") {
    return <Conversation key={state.channel.id} channel={state.channel} />;
  }
  return (
    <ConversationWaiting state={state.kind} channelId={state.waitingFor} />
  );
}

/**
 * Messages (R6DMs): direct conversations newest first, beside the one open.
 * A conversation's row shows its last line and, on your own, whether it was
 * read: one check sent, two in the chapter's colour read (#5519).
 *
 * The pencil in its header starts a new message (R15Messages), which takes
 * the conversation's place while it is written and is in the address
 * (`?new=1`), so Back closes it and a link opens it. Conversations the
 * member hid wait folded at the end of the list, and opening one brings it
 * back (`spec/behavior/chat/README.md` § Direct Messages).
 *
 * The first messages waiting to be accepted from other chapters are behind the
 * row over the list, and `?request=` names one of them, or all: their list
 * stands in this one's place, beside the one open. One the member sent is a row
 * of this list, and opens beside it.
 *
 * Opened over another page it is the conversation, the request or the new
 * message alone. Where there is no room for both, the list gives way to the
 * one open, which has an arrow back to it.
 */
/** Direct conversations sit in no category. */
const NO_CATEGORIES: readonly ChapterCategoryRow[] = [];

export function MessagesPage() {
  const { channels, query } = useOpenableChannels();
  const params = useSearchParams();
  const address = useAddress();
  const over = useOverAPage();
  // A hidden conversation opened by a link or a notification keeps its
  // usual place while it is the one open, so the list marks it, as today's
  // does (`spec/behavior/chat/README.md` § Direct Messages).
  // A request named beside it is the one open.
  const writing = params.get(NEW_PARAM) !== null;
  const requestId = writing
    ? null
    : params.get(WEB_ADDRESS_PARAMS.messages.request);
  // The list of them changes the list alone: the conversation stays.
  const requestOpen = requestId === REQUESTS_ALL ? null : requestId;
  const named = requestOpen === null ? params.get(CHANNEL_PARAM) : null;
  const direct = useMemo(
    () =>
      channels.filter(
        (channel) =>
          isDirectChannel(channel) && (!channel.hidden || channel.id === named),
      ),
    [channels, named],
  );
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const faceOf = useConversationFace();
  const latest = useAllLatest();
  const unread = useAllUnread();
  const { pinnedIds } = useSidebarPreferences();
  const [search, setSearch] = useKeptView("messages:search", "");
  const hidden = useMemo(
    () =>
      channels.filter(
        (channel) =>
          isDirectChannel(channel) && channel.hidden && channel.id !== named,
      ),
    [channels, named],
  );
  const [hiddenFolded, setHiddenFolded] = useKeptView("messages:hidden", true);
  const chapterId = useActiveChapterId();
  // Newest first, so nothing is drawn before all that decides the order is in.
  const coming = useFirstHold(
    query.coming || onFirstTry(latest),
    chapterId ?? "",
  );

  // A new message, in the conversation's place while it is written.
  const startNew = () => address.push({ [NEW_PARAM]: "1" });
  const stopNew = () =>
    over ? address.leave() : address.close([NEW_PARAM, OTHERS_PARAM]);
  // Over it, the other chapters to write to, or one of them.
  const others = params.get(OTHERS_PARAM);
  const openOthers = (at: string) => address.push({ [OTHERS_PARAM]: at });
  const closeOthers = () => address.close([OTHERS_PARAM]);
  const draftKept = useNewMessageDraftKept(viewerId, chapterId);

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
  const titleOf = (channel: ChatChannel) =>
    conversationTitle(channel, viewerId, names.byId);
  const ordered = useMemo(
    () =>
      orderConversations(direct, {
        latestAt: (channel) => latestById.get(channel.id)?.created_at,
        title: (channel) => conversationTitle(channel, viewerId, names.byId),
        pinned: (channel) => pinnedIds.has(channel.id),
      }),
    [direct, latestById, viewerId, names.byId, pinnedIds],
  );
  const shown = search.trim()
    ? ordered.filter((channel) =>
        conversationMatches(channel, titleOf(channel), search),
      )
    : ordered;
  const shared = useSharedConversations().data;
  const { received, sent } = requestsIn(shared);
  const requestsRow = useRequestsRow(search);
  const requestRowOf = useRequestRows();
  // For drawing only: a request is no conversation, and what counts, searches
  // or opens one never sees it.
  const rows = messagesRows(shown, requestsNamed(sent, search), {
    latestAt: (channel) => latestById.get(channel.id)?.created_at,
    pinned: (channel) => pinnedIds.has(channel.id),
  });
  // Which list stands beside the one open: the requests until it turns out to
  // be one the member sent, a conversation by now, or the last there was.
  const listed =
    requestId !== null &&
    (requestOpen === null || received.length > 0 || shared === undefined) &&
    !sent.some(({ id }) => id === requestOpen) &&
    !channels.some(
      (channel) => isOutsideRow(channel) && channel.request_id === requestId,
    )
      ? "requests"
      : "messages";
  const { list, onAnswered } = useListFocus({
    listed,
    openId: requestOpen,
    openAt: received.findIndex(({ id }) => id === requestOpen),
  });
  const counts = sidebarUnreadCounts({
    data: unread.data,
    isError: unread.isError,
  });
  // A group's active threads sit under it, as the rail's under a channel
  // (#5300); a search lists conversations only.
  const threadsByChannel = useSidebarThreads();

  // With room for one column (R15Shell) it is the list, or the conversation
  // open from it with a back arrow. With none named it shows the list rather
  // than landing on one.
  const single = !useRoomBeside();
  const stoodBare = useStoodBare(params);
  const state = useNamedConversation(
    "direct",
    named,
    ordered,
    channels,
    query,
    // A new message or a request opens on itself: landing would write the
    // address over it.
    !single && !writing && requestId === null && !stoodBare,
  );
  const open = state.kind === "open" ? state.channel : null;
  const go = useGoToConversation();
  const openThreadId = params.get(CHAT_THREAD_PARAM);
  // A conversation's own menu on a right click (#7899): the rows and order
  // of its header's ⋯ and of a channel's in the sidebar.
  const openRow = useCallback(
    (channelId: string) => go(chatAddress(channelId, "direct")),
    [go],
  );
  const openPane = useOpenPane(openRow, "direct");
  const menus = useChannelRowMenus({
    onOpen: openRow,
    categories: NO_CATEGORIES,
    isUnread: (channelId) => (counts?.get(channelId)?.unreadCount ?? 0) > 0,
    onPinnedMessages: (channel) => openPane(channel.id, "pinned"),
    conversations: { titleOf: (channel) => titleOf(channel as ChatChannel) },
  });

  const previewOf = (channel: ChatChannel) => {
    const row = latestById.get(channel.id);
    return row
      ? channelPreviewLine(row, {
          isOneToOne: isOneToOne(channel),
          viewerId,
          ...previewNames(names.nameFor),
        })
      : NO_MESSAGES_PREVIEW;
  };
  // The conversation a new message found or made takes its place: the
  // address it is written over, so Back doesn't come back to the pencil.
  const newMessage = (back?: WayBack) =>
    others !== null ? (
      <OtherChaptersPane
        at={others}
        onChapter={openOthers}
        onList={() => address.replace({ [OTHERS_PARAM]: OTHER_CHAPTERS_ALL })}
        onPicked={closeOthers}
        onOpenRequest={(id) => go(requestAddress(id), "replace")}
        onBack={closeOthers}
      />
    ) : (
      <NewMessagePane
        conversations={ordered}
        previewOf={previewOf}
        onOpen={(channelId) => go(chatAddress(channelId, "direct"), "replace")}
        onOpenRequest={(id) => go(requestAddress(id), "replace")}
        onOtherChapters={() => openOthers(OTHER_CHAPTERS_ALL)}
        onClose={stopNew}
        back={back}
      />
    );
  // Opening a hidden conversation is what brings it back to the list.
  const reopen = useReopenConversation(viewerId, {
    onOpen: (channelId) => go(chatAddress(channelId, "direct")),
    onFailed: (error) =>
      errorToast({
        line: failureLine(error, CONVERSATION_MENU_WORDS.reopenFailed),
        track: "chat-pages: reopen failed",
      }),
  });
  const row = (channel: ChatChannel, onOpen: () => void, folded = false) => {
    // A hidden conversation's last line isn't read: only its name.
    const kept = folded || channel.hidden === true;
    const title = titleOf(channel);
    const fresh = kept ? undefined : counts?.get(channel.id);
    const unread = fresh?.unreadCount ? unreadAnnouncement(fresh, true) : null;
    const status = kept
      ? null
      : conversationReadStatus(latestById.get(channel.id), viewerId);
    // Its threads, listed under it except while hidden or searching (#5300).
    const threads =
      kept || search.trim() ? undefined : threadsByChannel.get(channel.id);
    // An open thread listed under it is the current row instead, as in
    // Discord.
    const current =
      !writing &&
      open?.id === channel.id &&
      !listsThread(threads, openThreadId);
    return (
      <li key={channel.id}>
        <ConversationRow
          title={title}
          face={faceOf(channel)}
          line={kept ? null : previewOf(channel)}
          status={status}
          unread={unread}
          current={current}
          menu={folded ? undefined : () => menus.entriesFor(channel)}
          warm={warmsAddress(chatAddress(channel.id, "direct"))}
          onClick={onOpen}
        />
        <ThreadRows
          threads={threads}
          channelLabel={title}
          view="direct"
          lead="face"
        />
      </li>
    );
  };
  const none =
    !coming &&
    query.data !== undefined &&
    direct.length === 0 &&
    hidden.length === 0 &&
    received.length === 0 &&
    sent.length === 0;
  const nothingYet = <EmptyPlace place="messages" onAdd={startNew} />;

  // An arrow goes Back to the list, where this tab opened from it.
  const toMessages = () =>
    address.closeTo(CONVERSATION_PATHS.direct, listsAlone);
  const toRequests = () => address.push({ [REQUEST_PARAM]: REQUESTS_ALL });
  const backTo = (to: string, onBack: () => void): WayBack | undefined =>
    single && !over ? { to, onBack } : undefined;
  const requestPane = (id: string) => (
    <RequestPane
      key={id}
      id={id}
      back={
        listed === "requests"
          ? backTo(BETWEEN_WORDS.requests, () =>
              address.closeTo(requestAddress(REQUESTS_ALL), listsRequests),
            )
          : backTo(MESSAGES_PAGE_WORDS.title, toMessages)
      }
      onAnswered={(to) => {
        if (over) {
          address.finish();
          return;
        }
        onAnswered();
        go(
          to === "requests"
            ? requestAddress(REQUESTS_ALL)
            : CONVERSATION_PATHS.direct,
          "replace",
        );
      }}
    />
  );
  /** What stands beside the list, or in its place. */
  const opened = writing ? (
    newMessage(backTo(MESSAGES_PAGE_WORDS.title, stopNew))
  ) : requestOpen !== null ? (
    requestPane(requestOpen)
  ) : open ? (
    <Conversation
      key={open.id}
      channel={open}
      back={backTo(MESSAGES_PAGE_WORDS.title, toMessages)}
    />
  ) : null;

  if (over) {
    return (
      opened ??
      (state.kind === "failed" ? (
        <ListFailed query={query} />
      ) : (
        <ConversationWaiting state={state.kind} channelId={state.waitingFor} />
      ))
    );
  }

  return (
    <>
      {menus.dialogs}
      {single && opened ? null : listed === "requests" ? (
        <RequestsPane
          ref={list}
          width={single ? "fill" : "list"}
          openId={requestOpen}
          onOpen={(id) => go(requestAddress(id))}
          onBack={() =>
            requestOpen === null
              ? address.close([REQUEST_PARAM])
              : address.closeTo(CONVERSATION_PATHS.direct, listsConversations)
          }
        />
      ) : (
        <Pane
          ref={list}
          width={single ? "fill" : "list"}
          tabIndex={-1}
          aria-label={MESSAGES_PAGE_WORDS.title}
          className="fr:outline-none"
        >
          <PaneHeader
            title={MESSAGES_PAGE_WORDS.title}
            panes={
              <IconButton
                symbol="compose"
                label={
                  draftKept ? NEW_MESSAGE_WORDS.draftKept : NEW_MESSAGE_TITLE
                }
                tone={draftKept ? "on" : "plain"}
                aria-pressed={writing}
                onClick={writing ? stopNew : startNew}
              />
            }
          />
          <div className="fr:px-3.5 fr:pb-2">
            <SearchField
              size="base"
              value={search}
              onChange={setSearch}
              placeholder={MESSAGES_PAGE_WORDS.search}
            />
          </div>
          <PaneBody keep="messages">
            {(query.isError && channels.length === 0) ||
            // One column has no pane beside the list to say it in.
            (single && state.kind === "failed") ? (
              <ErrorCard
                title={MESSAGES_PAGE_WORDS.failed}
                error={query.error}
                onRetry={() => void query.refetch()}
              />
            ) : query.isPending || coming ? (
              <MessagesListSkeleton />
            ) : rows.length === 0 && !requestsRow && search.trim() ? (
              <NothingFound
                query={search}
                line={MESSAGES_PAGE_WORDS.noMatch}
                onClear={() => setSearch("")}
              />
            ) : none ? (
              // Beside the list, the pane shows it.
              single ? (
                nothingYet
              ) : null
            ) : (
              <>
                {requestsRow ? (
                  <RequestsRow row={requestsRow} onOpen={toRequests} />
                ) : null}
                <ul className={LIST_CLASS}>
                  {rows.map((each) =>
                    each.kind === "request" ? (
                      <RequestRow
                        key={each.id}
                        row={requestRowOf(each.request)}
                        sent
                        current={each.id === requestOpen}
                        onOpen={() => go(requestAddress(each.id))}
                      />
                    ) : (
                      row(each.conversation, () =>
                        go(chatAddress(each.id, "direct")),
                      )
                    ),
                  )}
                </ul>
                {hidden.length > 0 && !search.trim() ? (
                  <section>
                    <div className="fr:mt-2 fr:px-2.5">
                      <SectionHeader
                        title={HIDDEN_CONVERSATIONS_LABEL}
                        count={hidden.length}
                        folded={hiddenFolded}
                        onFoldedChange={setHiddenFolded}
                      />
                    </div>
                    {hiddenFolded ? null : (
                      <ul className={LIST_CLASS}>
                        {hidden.map((channel) =>
                          row(channel, () => reopen(channel), true),
                        )}
                      </ul>
                    )}
                  </section>
                ) : null}
              </>
            )}
          </PaneBody>
        </Pane>
      )}
      {opened ? (
        opened
      ) : single ? null : requestId !== null ? (
        <PickRequest />
      ) : state.kind === "failed" ? (
        <ListFailed query={query} />
      ) : (
        <Pane>
          <PaneBody className="fr:items-center fr:justify-center">
            {/* Nothing is said while the list is read again for a name. */}
            {state.kind === "checking" ? null : state.kind === "gone" ? (
              <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />
            ) : none ? (
              nothingYet
            ) : query.data && !coming ? (
              <EmptyLine line={MESSAGES_PAGE_WORDS.pick} />
            ) : null}
          </PaneBody>
        </Pane>
      )}
    </>
  );
}

/** `?new=1`: a new message is being written (`ONE_SHOT_ADDRESS_PARAMS`). */
const NEW_PARAM = ONE_SHOT_ADDRESS_PARAMS.new;
/** `&others=all`, or a chapter's id, while the other chapters stand over it. */
const OTHERS_PARAM = WEB_ADDRESS_PARAMS.messages.others;

const REQUEST_PARAM = WEB_ADDRESS_PARAMS.messages.request;

type WayBack = { to: string; onBack: () => void };

/** Messages with its list alone, which a narrow window shows. */
const listsAlone = (address: string) => {
  const { query } = partsOf(address);
  return ![CHANNEL_PARAM, REQUEST_PARAM, NEW_PARAM].some((name) =>
    query.has(name),
  );
};
/** Messages with its conversations in the list, beside one of them or not. */
const listsConversations = (address: string) => {
  const { query } = partsOf(address);
  return !query.has(REQUEST_PARAM) && !query.has(NEW_PARAM);
};
const listsRequests = (address: string) =>
  partsOf(address).query.get(REQUEST_PARAM) === REQUESTS_ALL;

/**
 * Whether Messages stood at its own address, with nothing open, before
 * something was picked there, and Back came to that again: it asks what to
 * open, as it did then, and doesn't open what was just gone back from.
 */
function useStoodBare(params: Pick<URLSearchParams, "toString">): boolean {
  const at = params.toString();
  const [read, setRead] = useState(() => ({ at, stood: wasStoodAt() }));
  if (read.at !== at) setRead({ at, stood: wasStoodAt() });
  return read.stood;
}

/** Every conversation the member can open, between chapters included. */
function useOpenableChannels() {
  const query = useAllChannels();
  const channels = useMemo(
    () => (Array.isArray(query.data) ? (query.data as ChatChannel[]) : []),
    [query.data],
  );
  return { channels, query };
}

/** What a chat page shows for its address. */
export type ConversationState =
  /** The list, or who is signed in, is still loading. */
  | { kind: "waiting" }
  /** Nothing is named and there is nothing to land on. */
  | { kind: "none" }
  /**
   * The named conversation isn't in the list held, which may be a minute
   * old: the list is read again before anything is called gone.
   */
  | { kind: "checking" }
  /** The named conversation isn't in the list held, and it didn't load again. */
  | { kind: "failed" }
  /** The named conversation isn't in the member's list, read afresh. */
  | { kind: "gone" }
  /** Nothing is named: open this one and say so in the address. */
  | { kind: "land"; channelId: string }
  /** Named on the other page: a direct one on chat, or a channel on Messages. */
  | { kind: "move"; channelId: string; view: ChatView }
  | { kind: "open"; channel: ChatChannel };

/**
 * A conversation is named by its id, or by its name as today's links may: a
 * chapter's own channel, never one between chapters that is called the same.
 */
function channelNamed(all: readonly ChatChannel[], named: string) {
  return (
    all.find((entry) => entry.id === named) ??
    all.find((entry) => entry.name === named && !isBetweenChapters(entry))
  );
}

/**
 * Which conversation a chat page shows, as today's chat decides it.
 * With none named, chat lands on the channel last open, then the chapter's
 * default; Messages lands only on the member's own last conversation,
 * since opening one they didn't pick would mark it read. Landing waits for
 * the member, whose last conversation it reads.
 */
export function conversationState(input: {
  view: ChatView;
  named: string | null;
  /** The member's conversations have answered. */
  loaded: boolean;
  /** Whether a bare address lands on one (not in a narrow window). */
  land: boolean;
  /** Over another page it opens either kind, as it has no list to be in. */
  either?: boolean;
  /** The conversations this page can land on. */
  candidates: readonly ChatChannel[];
  all: readonly ChatChannel[];
  /** The member's last conversation of this kind, `undefined` while unknown. */
  last: string | null | undefined;
  /**
   * The list is still being read, so a last conversation it lacks may only be
   * late: those between chapters come after the chapter's own.
   */
  reading: boolean;
  /**
   * The list was read again for this name and lacks it still. A link can name
   * a conversation newer than the list held (a direct conversation someone
   * just started, a channel the member was just added to), and a notification
   * is exactly when that happens.
   */
  gone: boolean;
  /** The list didn't load again, so nothing says the name is gone. */
  failed: boolean;
}): ConversationState {
  if (!input.loaded) return { kind: "waiting" };
  if (input.named) {
    const channel = channelNamed(input.all, input.named);
    if (!channel) {
      return {
        kind: input.gone ? "gone" : input.failed ? "failed" : "checking",
      };
    }
    const kind: ChatView = isDirectChannel(channel) ? "direct" : "channels";
    return input.either || kind === input.view
      ? { kind: "open", channel }
      : { kind: "move", channelId: channel.id, view: kind };
  }
  if (!input.land) return { kind: "none" };
  if (input.last === undefined) return { kind: "waiting" };
  if (
    input.reading &&
    input.last !== null &&
    !input.all.some((channel) => channel.id === input.last)
  ) {
    return { kind: "waiting" };
  }
  const landing =
    input.view === "direct"
      ? lastChannelLandingId(input.candidates, input.last)
      : landingChannelId(input.candidates, input.last);
  return landing ? { kind: "land", channelId: landing } : { kind: "none" };
}

/**
 * Where a page sends the address when it lands on a conversation or moves
 * to the page that shows its kind, or `null` when it stays. Both replace
 * the address, adding no step to Back, and both keep the message a link
 * named, so the conversation they end on still goes to it; a move keeps the
 * thread too, as today's chat does.
 */
export function redirectTarget(
  state: ConversationState,
  view: ChatView,
  named: { thread: string | null; message: string | null },
): string | null {
  if (state.kind === "land") {
    return withMessage(chatAddress(state.channelId, view), named.message);
  }
  if (state.kind === "move") {
    return withMessage(
      withThread(chatAddress(state.channelId, state.view), named.thread),
      named.message,
    );
  }
  return null;
}

/**
 * The conversation the address names on a page, or where the page lands
 * with none named. The page's own is remembered as the last one of its kind;
 * one opened over another page is not.
 */
function useNamedConversation(
  view: ChatView,
  /** The one the address names. */
  named: string | null,
  candidates: readonly ChatChannel[],
  all: readonly ChatChannel[],
  query: ReturnType<typeof useAllChannels>,
  land = true,
): ConversationState & {
  /** The conversation being waited for, when one is known (#8037). */
  waitingFor: string | null;
} {
  const params = useSearchParams();
  const go = useGoToConversation();
  const viewerId = useChatViewerId();
  const chapterId = useActiveChapterId();
  const queryClient = useContext(QueryClientContext);
  const apiClient = useFrappClientIfAny();
  const over = useOverAPage();
  const address = useAddress();
  const last = viewerId
    ? readLastChannel(viewerId, chapterId, view)
    : undefined;
  // Its rows, not its last read: a list that failed to refresh is still held,
  // and the conversation open from it stays.
  const loaded = query.data !== undefined;
  const gone = useGoneAfterRecheck(
    named,
    query,
    (_rows, name) => channelNamed(all, name) !== undefined,
  );
  const state = conversationState({
    view,
    named,
    loaded,
    land: land && !over,
    either: over,
    candidates,
    all,
    last,
    reading: query.isFetching,
    gone,
    failed: query.isError,
  });
  const prefetchId =
    state.kind === "land" || state.kind === "move"
      ? state.channelId
      : state.kind === "checking"
        ? isCandidateChannelId(named)
          ? named
          : null
        : state.kind === "waiting"
          ? isCandidateChannelId(named)
            ? named
            : land && isCandidateChannelId(last)
              ? last
              : null
          : null;
  useEffect(() => {
    if (!queryClient || !apiClient || !chapterId || !viewerId || !prefetchId) {
      return;
    }
    prefetchConversationMessages(queryClient, apiClient, prefetchId, viewerId);
  }, [chapterId, prefetchId, queryClient, apiClient, viewerId]);

  const target = redirectTarget(state, view, {
    thread: params.get(CHAT_THREAD_PARAM),
    message: params.get(CHAT_MESSAGE_PARAM),
  });
  useEffect(() => {
    if (target) go(target, "replace");
  }, [target, go]);

  const id = state.kind === "open" ? state.channel.id : null;
  // A link may name it by its name. The address says its id, which the
  // sidebar lights its row by.
  useEffect(() => {
    if (id && !over && named !== id) address.replace({ [CHANNEL_PARAM]: id });
  }, [id, over, named, address]);
  useEffect(() => {
    if (id && !over && viewerId)
      writeLastChannel(viewerId, chapterId, id, view);
  }, [id, over, viewerId, chapterId, view]);

  return { ...state, waitingFor: prefetchId };
}

/** The ways out of a pane that has no conversation to draw them, if any. */
function WaysOut() {
  const frame = usePaneFrame();
  const page = shellPageFor(usePathname() ?? "");
  return frame?.back || frame?.onClose ? (
    <PaneHeader title={page?.title ?? ""} titleHidden />
  ) : null;
}

/** The pane when the conversations didn't load, with a way to ask again. */
function ListFailed({ query }: { query: ReturnType<typeof useAllChannels> }) {
  return (
    <Pane>
      <WaysOut />
      <PaneBody className="fr:justify-center">
        <ErrorCard
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </PaneBody>
    </Pane>
  );
}

/**
 * The pane while a conversation is found, or when there is none to show.
 * While it loads it draws the conversation's own frame, on the background
 * the conversation will have (#8037):
 * what that channel resolved to last time on this device, then its own read
 * (`useWaitingBackground`), never a guess at the chapter's default, which a
 * direct conversation would flash.
 */
function ConversationWaiting({
  state,
  channelId,
}: {
  state: ConversationState["kind"];
  channelId: string | null;
}) {
  const background = useWaitingBackground(line(state) ? null : channelId);
  const said = line(state);
  if (!said) {
    return <ConversationFrame channelId={channelId} background={background} />;
  }
  return (
    <Pane>
      <WaysOut />
      <PaneBody className="fr:items-center fr:justify-center">
        <EmptyLine line={said} />
      </PaneBody>
    </Pane>
  );
}

/** What the waiting pane says instead of loading, if anything. */
function line(state: ConversationState["kind"]): string | null {
  return state === "gone"
    ? CHANNEL_VIEW_WORDS.gone
    : state === "none"
      ? CHANNEL_LIST_WORDS.none
      : null;
}
