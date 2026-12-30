"use client";

import { useCallback, useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { outsidePersonKey } from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  councilSectionKey,
  isBetweenChapters,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import type { SidebarSectionInput } from "./channel-sidebar";
import { useChapterScope } from "./chapter-scope";
import { resolveDisplayName, type DisplayNameMap } from "./display-names";
import { onFirstTry } from "./first-try";
import { optionMatchesSearch } from "./fuzzy-match";
import { markChannelBack } from "./gone-record";
import {
  conversationsIn,
  groupsIn,
  type SharedConversation,
  type SharedConversations,
  type SharedCouncil,
  type SharedDirect,
  type SharedGroup,
} from "./shared-conversations-cache";
import {
  useChannelLatestMessages,
  useChannelNotificationPreferences,
  useChannelUnreadCounts,
  useChannels,
  useRereadAtMuteEnd,
} from "./use-chat";
import { useFrappClient, type FrappClient } from "./use-frapp-client";

/**
 * The conversations between chapters (`spec/behavior/chat/between-chapters.md`)
 * have a list of their own and never enter the chapter's. What works on any
 * conversation the member has open (its page, badges, search) reads the two
 * together through the `useAll…` hooks here; what offers a chapter's own
 * channels (Forward, a picker, Settings) goes on reading `useChannels`, so
 * nothing is shared with another chapter by a list growing.
 */

/** How often a stopped member's list is read again, so a lift shows by itself. */
const STOPPED_REREAD_MS = 60_000;

function sharedConversationsQuery(client: FrappClient) {
  return queryOptions({
    queryKey: SHARED_CONVERSATIONS_KEY,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/shared-conversations", {
        signal,
      });
      if (error || !data) throw error ?? new Error("No conversations returned");
      // A job given back brings its channel back, so read stamps go again.
      for (const { id } of conversationsIn(data)) markChannelBack(id);
      return data;
    },
    // Sooner than the channel list's 60 s for the unread counts it carries,
    // and long enough that going back to a page doesn't ask again.
    staleTime: 30_000,
  });
}

type SharedReadOptions = {
  enabled?: boolean;
  /** How often to read it again, by what was last read; never by default. */
  againIn?: (list: SharedConversations | undefined) => number | false;
};

/**
 * Waits for the chapter's own channels to answer, or to fail: this list is
 * drawn under them, so it never holds them up.
 */
function useSharedBeside(
  channels: Pick<ReturnType<typeof useChannels>, "data" | "isError">,
  { enabled = true, againIn }: SharedReadOptions = {},
) {
  const client = useFrappClient();
  const scope = useChapterScope({ enabled });
  return useQuery({
    ...sharedConversationsQuery(client),
    enabled:
      enabled &&
      scope === "chapter" &&
      (channels.data !== undefined || channels.isError),
    refetchInterval: ({ state }) =>
      againIn?.(state.data) ||
      (state.data?.stopped ? STOPPED_REREAD_MS : false),
  });
}

/**
 * The caller's conversations between chapters, by council. It only watches for
 * the chapter's channels, which whoever draws them asks for: a page that holds
 * them back behind its first read isn't made to ask early by this one.
 */
export function useSharedConversations(options?: SharedReadOptions) {
  return useSharedBeside(useChannels({ enabled: false }), options);
}

/**
 * Whether Settings has the switch to be found by other chapters. Settings asks
 * from every page, so it hears of nothing else in the list, and never asks for
 * the list itself.
 */
export function useFindableOffered(): boolean {
  const client = useFrappClient();
  const { data } = useQuery({
    ...sharedConversationsQuery(client),
    enabled: false,
    select: findableOffered,
  });
  return data === true;
}

/** An API from before the switch says nothing of it. */
const findableOffered = (list: SharedConversations) =>
  (list.findable ?? null) !== null;

/** A council's conversation as a row beside the chapter's own channels. */
export type CouncilChannel = SharedConversation & {
  council: Omit<SharedCouncil, "channels">;
  /** The server's order, which a chapter's channels say the same way. */
  display_order: number;
};

/**
 * A conversation with someone at another chapter, as a row beside the chapter's
 * direct ones: named for them, with their id where a DM has its other member.
 * That id is never looked up on the roster or in who is online: they can be in
 * both chapters, and here they speak for the other one.
 */
export type OutsideChannel = SharedDirect & {
  name: string;
  member_ids: string[];
  display_order: number;
};

/**
 * A group between chapters as a row beside the chapter's own groups. `people`
 * says who else is in it by the name they go by outside their chapter, so none
 * is looked up on the roster.
 */
export type OutsideGroupChannel = Omit<SharedGroup, "name"> & {
  /** Empty while it goes by its people. */
  name: string;
  /** Everyone's but the member's own. */
  member_ids: string[];
  display_order: number;
};

/** A conversation between chapters as a row beside the chapter's own. */
export type SharedChannel =
  CouncilChannel | OutsideChannel | OutsideGroupChannel;

type SharedRows = {
  channels: SharedChannel[];
  unread: SharedConversation["unread"][];
  latest: NonNullable<SharedConversation["latest"]>[];
  levels: SharedConversation["notification"][];
};

const rowsOf = new WeakMap<SharedConversations, SharedRows>();

/** The list as rows shaped like the chapter's reads, built once per answer. */
function sharedRows(list: SharedConversations): SharedRows {
  const known = rowsOf.get(list);
  if (known) return known;
  const rows: SharedRows = { channels: [], unread: [], latest: [], levels: [] };
  for (const { unread, notification, latest } of conversationsIn(list)) {
    rows.unread.push(unread);
    rows.levels.push(notification);
    if (!latest) continue;
    // A sender in another chapter is on no roster here, so the row's own name
    // for them is what a preview falls back to.
    rows.latest.push({
      ...latest,
      author_name: latest.author_name ?? latest.sender_name,
    });
  }
  for (const direct of list.direct ?? []) {
    const { name, user_id: userId } = direct.person;
    rows.channels.push({
      ...direct,
      name,
      member_ids: userId ? [userId] : [],
      display_order: 0,
    });
  }
  for (const group of groupsIn(list)) {
    rows.channels.push({
      ...group,
      name: group.name ?? "",
      member_ids: group.people.map(({ user_id: userId }) => userId),
      display_order: 0,
    });
  }
  for (const { channels, ...council } of list.councils) {
    channels.forEach((channel, index) => {
      rows.channels.push({ ...channel, council, display_order: index });
    });
  }
  rowsOf.set(list, rows);
  return rows;
}

/**
 * The section each council's conversations stand in, after the member's own
 * channels: named for the council in a chapter, and for the chapters in the
 * council itself.
 */
export function councilSections(
  list: SharedConversations | undefined,
  isCouncil: boolean,
): SidebarSectionInput<CouncilChannel>[] {
  if (!list) return [];
  const channels = sharedRows(list).channels.filter(isCouncilRow);
  return list.councils.map((council) => ({
    key: councilSectionKey(council.id),
    label: isCouncil ? BETWEEN_WORDS.withChapters : council.name,
    channels: channels.filter((channel) => channel.council.id === council.id),
  }));
}

/** Whether a row from `useAllChannels` is a council's conversation. */
export function isCouncilRow(channel: object): channel is CouncilChannel {
  return "council" in channel && "council_officers" in channel;
}

/** Whether a row from `useAllChannels` is with someone at another chapter. */
export function isOutsideRow(channel: object): channel is OutsideChannel {
  return (
    "type" in channel && channel.type === "SHARED_DM" && "person" in channel
  );
}

/** Whether a row from `useAllChannels` is a group with people of other chapters. */
export function isGroupRow(channel: object): channel is OutsideGroupChannel {
  return (
    "type" in channel && channel.type === "SHARED_GROUP" && "people" in channel
  );
}

/** Under a group's name: "4 people, 2 chapters", the member included. */
export const outsideGroupLine = ({
  people,
  chapters,
}: Pick<SharedGroup, "people" | "chapters">): string =>
  BETWEEN_WORDS.groupLine(people.length + 1, chapters);

/**
 * Whether Messages' search leaves a conversation in: by its title, and for a
 * group between chapters by anyone in it, whom a given name or "+2" leaves out.
 */
export const conversationMatches = (
  channel: object,
  title: string,
  search: string,
): boolean =>
  optionMatchesSearch(
    {
      label: title,
      detail: isGroupRow(channel)
        ? channel.people.map(({ name }) => name).join(" ")
        : undefined,
    },
    search,
  );

/**
 * Everyone else in a conversation, by the name they go by there and the key New
 * message's To holds each under: a member of the viewer's own chapter by id,
 * anyone else for their chapter, since they can be in both. A group between
 * chapters says which each is there for.
 */
export function othersIn(
  channel: { type: string; member_ids?: readonly string[] | null },
  viewerId: string | null,
  names: DisplayNameMap,
): { key: string; name: string | null }[] {
  if (isOutsideRow(channel)) {
    const { person, chapter } = channel;
    const key = outsidePersonKey({ user_id: person.user_id, chapter });
    return [{ key, name: person.name }];
  }
  if (isGroupRow(channel)) {
    return channel.people.map(({ user_id, name, chapter_id: id }) => ({
      key:
        id === channel.my_chapter_id
          ? user_id
          : outsidePersonKey({ user_id, chapter: { id } }),
      name,
    }));
  }
  if (viewerId === null || isBetweenChapters(channel)) return [];
  return (channel.member_ids ?? [])
    .filter((id) => id !== viewerId)
    .map((id) => ({ key: id, name: resolveDisplayName(names, id) }));
}

/** The latest messages between chapters alone, shaped as the chapter's are. */
export function useSharedLatest({
  enabled,
  againIn,
}: {
  enabled: boolean;
  againIn: (latest: unknown) => number | false;
}) {
  const { data } = useSharedConversations({
    enabled,
    againIn: (list) => againIn(list && sharedRows(list).latest),
  });
  return data && sharedRows(data).latest;
}

type OwnRead<Row> = {
  data: Row[] | undefined;
  dataUpdatedAt: number;
  error: unknown;
  isError: boolean;
  isPending: boolean;
  isFetching: boolean;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  failureCount: number;
  errorUpdateCount: number;
  refetch: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
};

/**
 * The chapter's read with the shared rows after its own. It answers for the
 * chapter's: a list between chapters that is late or failing never holds back
 * or blanks what the chapter's says. With nothing shared, `data` is the
 * chapter's own array.
 */
function useWithShared<Row, Shared extends Row>(
  own: OwnRead<Row>,
  shared: ReturnType<typeof useSharedConversations>,
  pick: (rows: SharedRows) => Shared[],
): OwnRead<Row> {
  const extra = shared.data ? pick(sharedRows(shared.data)) : undefined;
  const data = useMemo(
    () => (own.data && extra?.length ? [...own.data, ...extra] : own.data),
    [own.data, extra],
  );
  const { refetch: rereadOwn } = own;
  const { refetch: rereadShared } = shared;
  const refetch = useCallback(
    (options?: { cancelRefetch?: boolean }) =>
      Promise.all([rereadOwn(options), rereadShared(options)]),
    [rereadOwn, rereadShared],
  );
  return {
    data,
    // As old as its older half, but for one that can't be read again.
    dataUpdatedAt:
      shared.data && !shared.isError
        ? Math.min(own.dataUpdatedAt, shared.dataUpdatedAt)
        : own.dataUpdatedAt,
    error: own.error,
    isError: own.isError,
    isPending: own.isPending,
    isFetching: own.isFetching,
    status: own.status,
    fetchStatus: own.fetchStatus,
    failureCount: own.failureCount,
    errorUpdateCount: own.errorUpdateCount,
    refetch,
  };
}

const channelsIn = (rows: SharedRows): unknown[] => rows.channels;
const unreadIn = (rows: SharedRows) => rows.unread;
const latestIn = (rows: SharedRows) => rows.latest;
const levelsIn = (rows: SharedRows) => rows.levels;

/**
 * Every conversation the member can open, the chapter's first: where one is
 * looked up by its id. An id in neither list is only missing once both have
 * answered, so this counts as fetching, paused or failed while either is.
 * `coming` while either is out for the first time: a list in order of what is
 * newest waits for both, or the second would push the first down.
 */
export function useAllChannels(options?: {
  enabled?: boolean;
}): OwnRead<unknown> & { coming: boolean } {
  const own = useChannels(options);
  const shared = useSharedBeside(own, options);
  const all = useWithShared<unknown, unknown>(own, shared, channelsIn);
  const sharedMissing = shared.isError && shared.data === undefined;
  return {
    ...all,
    coming: onFirstTry(own) || onFirstTry(shared),
    error: own.error ?? (sharedMissing ? shared.error : null),
    isError: own.isError || sharedMissing,
    isFetching: own.isFetching || shared.isFetching,
    fetchStatus:
      own.fetchStatus === "paused" || shared.fetchStatus === "paused"
        ? "paused"
        : own.fetchStatus === "fetching"
          ? "fetching"
          : shared.fetchStatus,
  };
}

/** `useChannelUnreadCounts`, for every conversation the member can open. */
export function useAllUnread(options?: { enabled?: boolean }) {
  return useWithShared(
    useChannelUnreadCounts(options),
    useSharedConversations(options),
    unreadIn,
  );
}

/** `useChannelLatestMessages`, for every conversation the member can open. */
export function useAllLatest(options?: { enabled?: boolean }) {
  return useWithShared(
    useChannelLatestMessages(options),
    useSharedConversations(options),
    latestIn,
  );
}

/** `useChannelNotificationPreferences`, for every conversation. */
export function useAllLevels() {
  const shared = useSharedConversations();
  useRereadAtMuteEnd(
    shared.data && sharedRows(shared.data).levels,
    SHARED_CONVERSATIONS_KEY,
  );
  return useWithShared(useChannelNotificationPreferences(), shared, levelsIn);
}
