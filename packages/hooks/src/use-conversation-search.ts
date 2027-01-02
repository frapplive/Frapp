"use client";

import { useMemo } from "react";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  isDirectChannel,
  SEARCH_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import {
  SEARCH_DATE_PRESETS,
  searchDateBounds,
  type SearchDateFilter,
  type SearchDatePreset,
} from "./chat-search-filters";
import {
  conversationTitle,
  memberLabel,
  resolveAuthorAvatar,
  resolveAuthorLabel,
} from "./display-names";
import { useKeptView } from "./kept-view";
import { matchWords } from "./lit-words";
import { useSearchHeld } from "./search-pace";
import { useAllChannels } from "./shared-conversations";
import { useDebouncedValue } from "./use-debounced-value";
import { useChapterDisplayNames, useMemberDisplayNames } from "./use-members";
import {
  isSearchRunnable,
  SEARCH_MIN_QUERY_LENGTH,
  useSearch,
  type SearchFilters,
} from "./use-search";

/** "From anyone": the From filter with nothing picked. */
const ANYONE = "";

/** What a search is asked: what was typed, and the filters. */
type Asked = {
  query: string;
  here: boolean;
  from: string;
  date: SearchDateFilter;
};
const NOTHING_ASKED: Asked = {
  query: "",
  here: true,
  from: ANYONE,
  date: { preset: "any" },
};

/** How long what is typed waits before it is asked for. */
const TYPING_SETTLES_MS = 200;

type Option<Value extends string> = { value: Value; label: string };

const DATE_OPTIONS: readonly Option<SearchDatePreset>[] =
  SEARCH_DATE_PRESETS.map(({ preset, label }) => ({
    value: preset,
    label: preset === "custom" ? SIDE_PANE_WORDS.pickDates : label,
  }));

/** The channel row, as far as a search reads it. */
type SearchedChannel = {
  id: string;
  name: string;
  type: string;
  member_ids?: string[] | null;
  people?: readonly { name: string }[];
};

/** A message a search found, as its row draws it. */
export type ConversationSearchHit = {
  id: string;
  channelId: string;
  createdAt: string;
  author: string;
  avatar: string | null;
  tint: ReturnType<
    ReturnType<typeof useMemberDisplayNames>["avatarTintFor"]
  > | null;
  /** Where a result from another conversation is: "in # Cabinet". */
  place: string | null;
  text: string;
};

/**
 * Search inside a conversation (R15Messages), web's pane and the phone's
 * screen: what is typed, the filters, and what the answer says. It starts
 * inside this conversation, and turning `here` off searches every
 * conversation the member can read.
 *
 * Every filter is part of the request, never a filter over what came back:
 * the server cuts the list to its limit across everything the member can
 * read, so narrowing here would lose a sender or a week that ranks below the
 * cut (`useSearch`). What is typed waits a moment before it is asked for; a
 * pick is asked for at once.
 *
 * `comingBack` is for a search gone back to, which has what it was asked
 * again. Left out, or for one just opened, it starts with nothing.
 */
export function useConversationSearch({
  channelId,
  viewerId,
  comingBack = false,
}: {
  channelId: string;
  viewerId: string | null;
  comingBack?: boolean;
}) {
  // Who is in this conversation, which between chapters is not who is in the
  // chapter: a hit from another conversation is named by the chapter's roster.
  const inside = useMemberDisplayNames();
  const outside = useChapterDisplayNames();
  const { byId } = inside;
  const channels = useAllChannels();

  const [{ query, here, from, date }, setAsked] = useKeptView<Asked>(
    `conversation-search:${channelId}`,
    NOTHING_ASKED,
    comingBack ? undefined : NOTHING_ASKED,
  );
  const ask = (next: Partial<Asked>) =>
    setAsked((was) => ({ ...was, ...next }));
  const setDate = (next: (was: SearchDateFilter) => SearchDateFilter) =>
    setAsked((was) => ({ ...was, date: next(was.date) }));

  const typed = query.trim();
  const debounced = useDebouncedValue(typed, TYPING_SETTLES_MS);
  // Typed, and not yet asked for: the list under it is the last search's.
  const settling = typed !== debounced;

  const filters = useMemo<SearchFilters>(
    () => ({
      ...(here ? { channelId } : {}),
      ...(from ? { fromUserId: from } : {}),
      ...searchDateBounds(date, new Date()),
    }),
    [here, channelId, from, date],
  );
  const runnable = isSearchRunnable(debounced, filters);
  const search = useSearch(debounced, filters);
  const held = useSearchHeld();

  const messages = useMemo<ChatMessage[]>(() => {
    const payload = search.data?.payload as { messages?: unknown } | undefined;
    return (
      Array.isArray(payload?.messages)
        ? (payload.messages as ChatMessage[])
        : []
    ).filter((message) => typeof message.channel_id === "string");
  }, [search.data]);
  const timedOut = Boolean(search.data?.timedOutSources.includes("messages"));
  const pending = settling || (search.isFetching && !search.data);

  const people = useMemo<Option<string>[]>(
    () => [
      { value: ANYONE, label: SIDE_PANE_WORDS.fromAnyone },
      ...Object.keys(byId)
        .map((userId) => ({
          value: userId,
          label: memberLabel(byId[userId], userId),
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [byId],
  );

  const channelById = useMemo(() => {
    const list = Array.isArray(channels.data)
      ? (channels.data as SearchedChannel[])
      : [];
    return new Map(list.map((channel) => [channel.id, channel]));
  }, [channels.data]);
  /** A conversation's name: the channel's, or who a direct one is with. */
  const titleOf = (channel: SearchedChannel): string =>
    isDirectChannel(channel)
      ? conversationTitle(channel, viewerId, outside.byId)
      : channel.name;
  const placeOf = (hitChannelId: string): string | null => {
    if (hitChannelId === channelId) return null;
    const channel = channelById.get(hitChannelId);
    if (!channel) return null;
    return SIDE_PANE_WORDS.resultIn(titleOf(channel), isDirectChannel(channel));
  };

  const count = SIDE_PANE_WORDS.resultCount(messages.length);
  const shows = !runnable
    ? "hint"
    : pending
      ? held
        ? "held"
        : "searching"
      : search.isError
        ? "failed"
        : messages.length === 0
          ? "none"
          : "found";

  return {
    query,
    setQuery: (next: string) => ask({ query: next }),
    here,
    toggleHere: () => ask({ here: !here }),
    from: {
      value: from,
      options: people,
      onChange: (next: string) => ask({ from: next }),
      says: (option: Option<string>) =>
        option.value === ANYONE
          ? SIDE_PANE_WORDS.from
          : SIDE_PANE_WORDS.fromPicked(option.label),
    },
    date: {
      value: date.preset,
      options: DATE_OPTIONS,
      onChange: (preset: SearchDatePreset) =>
        setDate((current) => ({ ...current, preset })),
      says: (option: Option<SearchDatePreset>) =>
        option.value === "any" ? SIDE_PANE_WORDS.date : option.label,
    },
    /** The two days of Pick dates, while it is picked. */
    days:
      date.preset === "custom"
        ? {
            from: date.from ?? null,
            to: date.to ?? null,
            setFrom: (day: string | null) =>
              setDate((current) => ({ ...current, from: day || undefined })),
            setTo: (day: string | null) =>
              setDate((current) => ({ ...current, to: day || undefined })),
          }
        : null,
    /** What stands under the filters. */
    shows: shows as "hint" | "held" | "searching" | "failed" | "none" | "found",
    /** The line for `hint`, `held`, `none` and over what was `found`. */
    line:
      shows === "hint"
        ? SIDE_PANE_WORDS.searchHint(SEARCH_MIN_QUERY_LENGTH)
        : shows === "held"
          ? SEARCH_WORDS.tooMany
          : shows === "none"
            ? timedOut
              ? SIDE_PANE_WORDS.searchTimedOut
              : SIDE_PANE_WORDS.noResults
            : timedOut
              ? SIDE_PANE_WORDS.searchPartial
              : count,
    /** The search stopped before it had looked everywhere. */
    timedOut,
    /**
     * What a screen reader is told: that it waits, or the count, only for a
     * search that finished: "0 messages" over a search that failed or stopped
     * early would say nothing was found when nobody finished looking
     * (`spec/behavior/search.md`).
     */
    counted:
      shows === "held"
        ? SEARCH_WORDS.tooMany
        : (shows === "none" || shows === "found") && !timedOut
          ? count
          : "",
    error: search.error,
    retrying: search.isFetching,
    retry: () => void search.refetch(),
    hits: messages.map((message): ConversationSearchHit => {
      const hitChannelId = message.channel_id as string;
      const { nameFor, avatarFor, avatarTintFor } =
        hitChannelId === channelId ? inside : outside;
      return {
        id: message.id,
        channelId: hitChannelId,
        createdAt: message.created_at,
        author: resolveAuthorLabel(message, nameFor, null),
        avatar: resolveAuthorAvatar(message, avatarFor, undefined),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
        place: placeOf(hitChannelId),
        text: replyPreviewText(message),
      };
    }),
    /** The searched words, for lighting where they appear (`litParts`). */
    words: useMemo(() => matchWords(debounced), [debounced]),
    titleOf,
  };
}
