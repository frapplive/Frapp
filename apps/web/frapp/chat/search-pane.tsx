"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { splitEmoji } from "@repo/chat-core/emoji-image";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatDay, formatTimestampFull } from "@repo/formatting";
import {
  isSearchRunnable,
  memberLabel,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  SEARCH_MIN_QUERY_LENGTH,
  useChannels,
  useMemberDisplayNames,
  useSearch,
  type SearchFilters,
  conversationTitle,
} from "@repo/hooks";
import {
  SEARCH_DATE_PRESETS,
  searchDateBounds,
  type SearchDateFilter,
  type SearchDatePreset,
} from "@repo/hooks/chat-search-filters";
import { useDebouncedValue } from "@repo/hooks/use-debounced-value";
import { isDirectChannel, SIDE_PANE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Chip } from "../ui/chip";
import { Emoji, EmojiText } from "../ui/emoji";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker, type PickerOption } from "../ui/picker";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/** A message a search found, and the conversation it is in. */
export type SearchHit = { channelId: string; messageId: string };

/** "From anyone": the From filter with nothing picked. */
const ANYONE = "";

/**
 * Search inside a conversation (R15Messages): beside it, where Members and
 * a thread open. It starts inside this conversation, and turning the chip
 * off searches every conversation the member can read. Two filters, From
 * and Date; picking a result goes to its message, in its own conversation
 * when that is another one.
 *
 * Every filter is part of the request, never a filter over what came back:
 * the server cuts the list to its limit across everything the member can
 * read, so narrowing here would lose a sender or a week that ranks below
 * the cut (`useSearch`). What is typed waits a moment before it is asked
 * for; a pick is asked for at once.
 *
 * The match is lit where the words appear as typed. The server sends the
 * message, not a snippet around the match (#1356).
 */
export function SearchPane({
  channelId,
  name,
  direct,
  onOpen,
  onClose,
  back,
}: {
  channelId: string;
  /** The conversation's name: "Brothers", or the person. */
  name: string;
  direct: boolean;
  /** Goes to a result's message. */
  onOpen: (hit: SearchHit) => void;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const viewerId = useChatViewerId();
  const { byId, nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const channels = useChannels();

  const [query, setQuery] = useState("");
  const [here, setHere] = useState(true);
  const [from, setFrom] = useState(ANYONE);
  const [date, setDate] = useState<SearchDateFilter>({ preset: "any" });

  const text = query.trim();
  const debounced = useDebouncedValue(text, 200);
  // Typed, and not yet asked for: the list under it is the last search's.
  const settling = text !== debounced;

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

  const hits = useMemo<ChatMessage[]>(() => {
    const payload = search.data?.payload as { messages?: unknown } | undefined;
    return (
      Array.isArray(payload?.messages)
        ? (payload.messages as ChatMessage[])
        : []
    ).filter((message) => typeof message.channel_id === "string");
  }, [search.data]);
  const timedOut = Boolean(search.data?.timedOutSources.includes("messages"));
  const pending = settling || (search.isFetching && !search.data);

  const people = useMemo<PickerOption<string>[]>(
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
      ? (channels.data as ChatChannel[])
      : [];
    return new Map(list.map((channel) => [channel.id, channel]));
  }, [channels.data]);
  /** Where a result from another conversation is: "in # Cabinet". */
  const placeOf = (hitChannelId: string): string | null => {
    if (hitChannelId === channelId) return null;
    const channel = channelById.get(hitChannelId);
    if (!channel) return null;
    const isDirect = isDirectChannel(channel);
    const title = isDirect
      ? conversationTitle(channel, viewerId, byId)
      : channel.name;
    return SIDE_PANE_WORDS.resultIn(title, isDirect);
  };

  const words = useMemo(() => matchWords(debounced), [debounced]);

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  return (
    <Pane width={back ? "fill" : "side"} aria-label={SIDE_PANE_WORDS.search}>
      <PaneHeader
        compact
        title={SIDE_PANE_WORDS.search}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <div className={cn("fr:flex fr:shrink-0 fr:flex-col fr:gap-2.5 fr:pb-3", edgeClass)}>
        <SearchField
          autoFocus
          value={query}
          onChange={setQuery}
          placeholder={SIDE_PANE_WORDS.searchPlaceholder}
          // Escape clears what was typed; on the empty field it closes the
          // pane, as it closes a thread.
          onLeave={back ? back.onBack : onClose}
        />
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
          <Chip pressed={here} onPress={() => setHere(!here)}>
            {SIDE_PANE_WORDS.searchIn(name, direct)}
          </Chip>
          <Picker
            size="chip"
            label={SIDE_PANE_WORDS.from}
            value={from}
            onChange={setFrom}
            options={people}
            says={(option) =>
              option.value === ANYONE
                ? SIDE_PANE_WORDS.from
                : SIDE_PANE_WORDS.fromPicked(option.label)
            }
          />
          <Picker<SearchDatePreset>
            size="chip"
            label={SIDE_PANE_WORDS.date}
            value={date.preset}
            onChange={(preset) =>
              setDate((current) => ({ ...current, preset }))
            }
            options={DATE_OPTIONS}
            says={(option) =>
              option.value === "any" ? SIDE_PANE_WORDS.date : option.label
            }
          />
        </div>
        {date.preset === "custom" ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
            <DateField
              size="chip"
              label={SIDE_PANE_WORDS.dateFrom}
              placeholder={SIDE_PANE_WORDS.dateFrom}
              value={date.from ?? null}
              onChange={(day) =>
                setDate((current) => ({ ...current, from: day || undefined }))
              }
            />
            <DateField
              size="chip"
              label={SIDE_PANE_WORDS.dateTo}
              placeholder={SIDE_PANE_WORDS.dateTo}
              value={date.to ?? null}
              onChange={(day) =>
                setDate((current) => ({ ...current, to: day || undefined }))
              }
            />
          </div>
        ) : null}
      </div>
      {/* Says the count to a screen reader, only for a search that finished:
          "0 messages" over a search that failed or stopped early would say
          nothing was found when nobody finished looking
          (`spec/behavior/search.md`). Always here, and only its words
          change, because a region added with its words isn't announced. */}
      <p role="status" aria-live="polite" className="fr:sr-only">
        {runnable && !pending && !search.isError && !timedOut
          ? SIDE_PANE_WORDS.resultCount(hits.length)
          : ""}
      </p>
      <div data-scroll-gutter className={cn("fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4", edgeClass)}>
        {!runnable ? (
          <EmptyLine>
            {SIDE_PANE_WORDS.searchHint(SEARCH_MIN_QUERY_LENGTH)}
          </EmptyLine>
        ) : pending ? (
          <Skeleton label={SIDE_PANE_WORDS.searching}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="person" width="long" />
            <SkeletonRow lead="person" width="short" />
          </Skeleton>
        ) : search.isError ? (
          <ErrorCard
            title={SIDE_PANE_WORDS.searchFailed}
            error={search.error}
            onRetry={() => void search.refetch()}
          />
        ) : hits.length === 0 ? (
          <EmptyLine>
            {timedOut
              ? SIDE_PANE_WORDS.searchTimedOut
              : SIDE_PANE_WORDS.noResults}
          </EmptyLine>
        ) : (
          <>
            <p
              aria-hidden={timedOut ? undefined : true}
              className="fr:m-0 fr:pb-2 fr:text-meta fr:text-text-muted"
            >
              {timedOut
                ? SIDE_PANE_WORDS.searchPartial
                : SIDE_PANE_WORDS.resultCount(hits.length)}
            </p>
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0">
              {hits.map((message) => {
                const author = resolveAuthorLabel(message, nameFor, null);
                const place = placeOf(message.channel_id as string);
                return (
                  <li key={message.id}>
                    <button
                      type="button"
                      onClick={() =>
                        onOpen({
                          channelId: message.channel_id as string,
                          messageId: message.id,
                        })
                      }
                      className={cn(
                        "fr:flex fr:w-full fr:cursor-pointer fr:items-start fr:gap-3 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-2 fr:py-2 fr:text-left fr:text-text fr:hover:bg-fill-hover",
                        FOCUS_CLASS,
                      )}
                    >
                      <Face
                        name={author}
                        src={resolveAuthorAvatar(message, avatarFor, undefined)}
                        tint={
                          message.sender_id
                            ? avatarTintFor(message.sender_id)
                            : null
                        }
                        size="medium"
                        className="fr:mt-0.5"
                      />
                      <span className="fr:min-w-0 fr:flex-1">
                        <span className="fr:flex fr:items-baseline fr:gap-2">
                          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:font-semibold">
                            <EmojiText text={author} />
                          </span>
                          <HoverWord
                            word={
                              formatTimestampFull(message.created_at) ??
                              undefined
                            }
                            verbatim
                          >
                            <time
                              dateTime={message.created_at}
                              className="fr:shrink-0 fr:text-small fr:text-text-faint"
                            >
                              {formatDay(message.created_at)}
                            </time>
                          </HoverWord>
                        </span>
                        {place ? (
                          <span className="fr:block fr:truncate fr:text-small fr:text-text-faint">
                            <EmojiText text={place} />
                          </span>
                        ) : null}
                        <span className="fr:line-clamp-3 fr:text-label fr:break-words fr:text-text-muted">
                          {lit(replyPreviewText(message), words)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Pane>
  );
}

const DATE_OPTIONS: readonly PickerOption<SearchDatePreset>[] =
  SEARCH_DATE_PRESETS.map(({ preset, label }) => ({
    value: preset,
    label: preset === "custom" ? SIDE_PANE_WORDS.pickDates : label,
  }));

/** The words of a search, longest first, for lighting where they appear. */
export function matchWords(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
}

const MARK_TIGHT_CLASS =
  "fr:rounded-mark fr:bg-accent-subtle-bg fr:text-accent-text";
const MARK_CLASS = `${MARK_TIGHT_CLASS} fr:px-0.5`;

/**
 * A result's words with each place a searched word appears lit
 * (R15Messages), whatever its case. The text is the member's own, so it is
 * cut and wrapped, never read as markup.
 *
 * Each emoji in it is drawn as Noto's (#6735) and is never cut: one a
 * searched word falls inside ("👍" in "👍🏽", "👨" in a family) is lit whole,
 * so its halves never draw as two images.
 */
export function lit(
  text: string,
  words: readonly string[],
  /** Inside a name: the lit letters keep their place in the word. */
  tight = false,
): ReactNode {
  if (words.length === 0) return <EmojiText text={text} />;
  const markClass = tight ? MARK_TIGHT_CLASS : MARK_CLASS;
  return splitEmoji(text).map((part, index) => {
    if (part.kind === "text") {
      return (
        <Fragment key={index}>{litWords(part.text, words, markClass)}</Fragment>
      );
    }
    const emoji = <Emoji emoji={part.emoji} />;
    return words.some((word) => part.emoji.includes(word)) ? (
      <mark key={index} className={markClass}>
        {emoji}
      </mark>
    ) : (
      <Fragment key={index}>{emoji}</Fragment>
    );
  });
}

/**
 * Lowercase that keeps every character's length, so a place found in it is
 * the same place in the words: a letter whose lowercase is longer ("İ"
 * becomes "i̇") stays as it is.
 */
function foldCase(text: string): string {
  let folded = "";
  for (const char of text) {
    const lower = char.toLowerCase();
    folded += lower.length === char.length ? lower : char;
  }
  return folded;
}

/** Words with no emoji in them, each searched word lit. */
function litWords(
  text: string,
  words: readonly string[],
  markClass: string,
): ReactNode {
  const lower = foldCase(text);
  const parts: ReactNode[] = [];
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let found = "";
    for (const word of words) {
      const index = lower.indexOf(word, at);
      if (index !== -1 && (next === -1 || index < next)) {
        next = index;
        found = word;
      }
    }
    if (next === -1) break;
    if (next > at) parts.push(text.slice(at, next));
    parts.push(
      <mark key={next} className={markClass}>
        {text.slice(next, next + found.length)}
      </mark>,
    );
    at = next + found.length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts.map((part, index) => <Fragment key={index}>{part}</Fragment>);
}
