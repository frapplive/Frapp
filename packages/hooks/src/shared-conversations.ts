"use client";

import { useCallback, useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import {
  BETWEEN_WORDS,
  councilJobPeople,
  councilSectionKey,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import type { SidebarSectionInput } from "./channel-sidebar";
import { useChapterScope } from "./chapter-scope";
import { markChannelBack } from "./gone-record";
import type {
  SharedConversation,
  SharedConversations,
  SharedCouncil,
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

export function sharedConversationsQuery(client: FrappClient) {
  return queryOptions({
    queryKey: SHARED_CONVERSATIONS_KEY,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/shared-conversations", {
        signal,
      });
      if (error || !data) throw error ?? new Error("No conversations returned");
      // A job given back brings its channel back, so read stamps go again.
      for (const { channels } of data.councils) {
        for (const { id } of channels) markChannelBack(id);
      }
      return data;
    },
    // The unread counts it carries are drawn beside the chapter's.
    staleTime: 15_000,
  });
}

/**
 * Waits for the chapter's own channels to answer, or to fail: this list is
 * drawn under them, so it never holds them up.
 */
function useSharedBeside(
  channels: Pick<ReturnType<typeof useChannels>, "data" | "isError">,
  enabled: boolean,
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
      state.data?.stopped ? STOPPED_REREAD_MS : false,
  });
}

/**
 * The caller's conversations between chapters, by council. It only watches for
 * the chapter's channels, which whoever draws them asks for: a page that holds
 * them back behind its first read isn't made to ask early by this one.
 */
export function useSharedConversations(options?: { enabled?: boolean }) {
  return useSharedBeside(
    useChannels({ enabled: false }),
    options?.enabled ?? true,
  );
}

/** A conversation between chapters as a row beside the chapter's own. */
export type SharedChannel = SharedConversation & {
  council: Omit<SharedCouncil, "channels">;
  /** The server's order, which a chapter's channels say the same way. */
  display_order: number;
};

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
  for (const { channels, ...council } of list.councils) {
    channels.forEach((channel, index) => {
      rows.channels.push({ ...channel, council, display_order: index });
      rows.unread.push(channel.unread);
      rows.levels.push(channel.notification);
      if (!channel.latest) return;
      // A sender in another chapter is on no roster here, so the row's own
      // name for them is what a preview falls back to.
      rows.latest.push({
        ...channel.latest,
        author_name: channel.latest.author_name ?? channel.latest.sender_name,
      });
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
): SidebarSectionInput<SharedChannel>[] {
  if (!list) return [];
  const { channels } = sharedRows(list);
  return list.councils.map((council) => ({
    key: councilSectionKey(council.id),
    label: isCouncil ? BETWEEN_WORDS.withChapters : council.name,
    channels: channels.filter((channel) => channel.council.id === council.id),
  }));
}

/** Whether a row from `useAllChannels` is a conversation between chapters. */
export function isSharedRow(channel: object): channel is SharedChannel {
  return "council" in channel && "council_officers" in channel;
}

/** Under a conversation's name: "17 presidents", "34 officers". */
export function sharedChannelLine(
  channel: Pick<SharedConversation, "job" | "officers">,
): string {
  return councilJobPeople(channel.job, channel.officers);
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
 */
export function useAllChannels(options?: {
  enabled?: boolean;
}): OwnRead<unknown> {
  const own = useChannels(options);
  const shared = useSharedBeside(own, options?.enabled ?? true);
  const all = useWithShared<unknown, unknown>(own, shared, channelsIn);
  const sharedMissing = shared.isError && shared.data === undefined;
  return {
    ...all,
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
