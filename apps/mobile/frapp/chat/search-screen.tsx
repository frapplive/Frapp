import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatDay } from "@repo/formatting";
import {
  conversationTitle,
  isSearchRunnable,
  memberLabel,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  SEARCH_MIN_QUERY_LENGTH,
  useChannels,
  useMemberDisplayNames,
  useSearch,
  useViewerUserId,
  type SearchFilters,
} from "@repo/hooks";
import {
  SEARCH_DATE_PRESETS,
  searchDateBounds,
  type SearchDateFilter,
  type SearchDatePreset,
} from "@repo/hooks/chat-search-filters";
import { useDebouncedValue } from "@repo/hooks/use-debounced-value";
import { isDirectChannel, SIDE_PANE_WORDS } from "@repo/validation";
import { channelPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker, type PickerOption } from "../ui/picker";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { LitWords, matchWords } from "../ui/lit";
import { requestJump } from "./jump-request";
import { type ScreenChannel, useScreenChannel } from "./screen-channel";

/** "From anyone": the From filter with nothing picked. */
const ANYONE = "";

const DATE_OPTIONS: readonly PickerOption<SearchDatePreset>[] =
  SEARCH_DATE_PRESETS.map(({ preset, label }) => ({
    value: preset,
    label: preset === "custom" ? SIDE_PANE_WORDS.pickDates : label,
  }));

/**
 * A search inside a conversation on the phone (#6993, the phone's half of
 * web's `SearchPane`, R15Messages), pushed over it from the header's
 * search: the field in the header's place, as the phone's own Search
 * screen has it (R10Phones), then web's chip and filters. It starts inside
 * this conversation, and turning the chip off searches every conversation
 * the member can read. Two filters, From and Date. Same structure, options
 * and words as web's (`SIDE_PANE_WORDS`).
 *
 * Every filter is part of the request, never a filter over what came back
 * (`useSearch`, as on web). What is typed waits a moment before it is asked
 * for; a pick is asked for at once.
 *
 * A result in this conversation goes back to it and goes to the message
 * (`jump-request.ts`); one in another conversation opens that one at the
 * message, in this screen's place, so Back still leads to this one's.
 */
export function SearchScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const { channel } = useScreenChannel(channelId);
  const viewerId = useViewerUserId();
  const { byId, nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const channels = useChannels();

  const [query, setQuery] = useState("");
  const [here, setHere] = useState(true);
  const [from, setFrom] = useState(ANYONE);
  const [date, setDate] = useState<SearchDateFilter>({ preset: "any" });

  const typed = query.trim();
  const debounced = useDebouncedValue(typed, 200);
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
      ? (channels.data as ScreenChannel[])
      : [];
    return new Map(list.map((entry) => [entry.id, entry]));
  }, [channels.data]);
  const titleOf = (entry: ScreenChannel) =>
    isDirectChannel(entry)
      ? conversationTitle(entry, viewerId, byId)
      : entry.name;
  /** Where a result from another conversation is: "in # Cabinet". */
  const placeOf = (hitChannelId: string): string | null => {
    if (hitChannelId === channelId) return null;
    const entry = channelById.get(hitChannelId);
    if (!entry) return null;
    return SIDE_PANE_WORDS.resultIn(titleOf(entry), isDirectChannel(entry));
  };

  // Says the count to a screen reader, only for a search that finished, as
  // web's does: "0 messages" over a search that failed or stopped early
  // would say nothing was found when nobody finished looking
  // (`spec/behavior/search.md`). Said by hand: iOS has no live region.
  const counted =
    runnable && !pending && !search.isError && !timedOut
      ? SIDE_PANE_WORDS.resultCount(hits.length)
      : "";
  useEffect(() => {
    if (counted) AccessibilityInfo.announceForAccessibility(counted);
  }, [counted]);

  const direct = channel !== null && isDirectChannel(channel);
  const name = channel ? titleOf(channel) : "";
  const words = useMemo(() => matchWords(debounced), [debounced]);

  const open = (message: ChatMessage) => {
    const hitChannelId = message.channel_id as string;
    if (hitChannelId === channelId) {
      requestJump(channelId, message.id);
      router.back();
    } else {
      router.replace(channelPath(hitChannelId, message.id));
    }
  };

  let results: ReactNode;
  if (!runnable) {
    results = (
      <EmptyLine line={SIDE_PANE_WORDS.searchHint(SEARCH_MIN_QUERY_LENGTH)} />
    );
  } else if (pending) {
    results = (
      <Skeleton label={SIDE_PANE_WORDS.searching}>
        <SkeletonRow />
        <SkeletonRow width="long" />
        <SkeletonRow width="short" />
      </Skeleton>
    );
  } else if (search.isError) {
    results = (
      <View style={styles.inset}>
        <ErrorCard
          title={SIDE_PANE_WORDS.searchFailed}
          error={search.error}
          retrying={search.isFetching}
          onRetry={() => void search.refetch()}
        />
      </View>
    );
  } else if (hits.length === 0) {
    results = (
      <EmptyLine
        line={
          timedOut ? SIDE_PANE_WORDS.searchTimedOut : SIDE_PANE_WORDS.noResults
        }
      />
    );
  } else {
    results = (
      <View style={styles.inset}>
        <Text
          style={styles.count}
          // Said once, by the announcement above, unless the search stopped
          // early: then this is the only place that says so.
          importantForAccessibility={timedOut ? "auto" : "no-hide-descendants"}
          accessibilityElementsHidden={!timedOut}
        >
          {timedOut
            ? SIDE_PANE_WORDS.searchPartial
            : SIDE_PANE_WORDS.resultCount(hits.length)}
        </Text>
        {hits.map((message) => {
          const author = resolveAuthorLabel(message, nameFor, null);
          const place = placeOf(message.channel_id as string);
          return (
            <Pressable
              key={message.id}
              accessibilityRole="button"
              onPress={() => open(message)}
              style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
            >
              <Face
                name={author}
                src={resolveAuthorAvatar(message, avatarFor, undefined)}
                tint={
                  message.sender_id ? avatarTintFor(message.sender_id) : null
                }
                size="medium"
              />
              <View style={styles.hitText}>
                <View style={styles.hitHead}>
                  <Text numberOfLines={1} style={styles.author}>
                    {emojiText(author, "label")}
                  </Text>
                  <Text style={styles.day}>
                    {formatDay(message.created_at)}
                  </Text>
                </View>
                {place ? (
                  <Text numberOfLines={1} style={styles.place}>
                    {emojiText(place, "small")}
                  </Text>
                ) : null}
                <Text numberOfLines={3} style={styles.words}>
                  <LitWords text={replyPreviewText(message)} words={words} />
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={name ? (direct ? name : `# ${name}`) : undefined}
          thing={SIDE_PANE_WORDS.search}
          field={
            <SearchField
              autoFocus
              onWash
              value={query}
              onChange={setQuery}
              placeholder={SIDE_PANE_WORDS.searchPlaceholder}
            />
          }
        />
      }
    >
      <View style={styles.filters}>
        <View style={styles.filterRow}>
          {name ? (
            <Chip
              label={SIDE_PANE_WORDS.searchIn(name, direct)}
              pressed={here}
              onPress={() => setHere(!here)}
            />
          ) : null}
          <Picker
            size="small"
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
            size="small"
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
        </View>
        {date.preset === "custom" ? (
          <View style={styles.filterRow}>
            <DateField
              size="small"
              label={SIDE_PANE_WORDS.dateFrom}
              placeholder={SIDE_PANE_WORDS.dateFrom}
              value={date.from ?? null}
              onChange={(day) =>
                setDate((current) => ({ ...current, from: day || undefined }))
              }
            />
            <DateField
              size="small"
              label={SIDE_PANE_WORDS.dateTo}
              placeholder={SIDE_PANE_WORDS.dateTo}
              value={date.to ?? null}
              onChange={(day) =>
                setDate((current) => ({ ...current, to: day || undefined }))
              }
            />
          </View>
        ) : null}
      </View>
      {results}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  filters: {
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  count: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    paddingBottom: space[2],
  },
  hit: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingHorizontal: space[2],
    paddingVertical: space[2],
    borderRadius: radius.control,
  },
  pressed: { backgroundColor: color.fillActive },
  hitText: { flex: 1, minWidth: 0 },
  hitHead: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  author: {
    ...text("label", "semibold"),
    flex: 1,
    minWidth: 0,
    color: color.text,
  },
  day: { ...text("small"), color: color.textFaint },
  place: { ...text("small"), color: color.textFaint },
  words: { ...text("label"), color: color.textMuted },
});
