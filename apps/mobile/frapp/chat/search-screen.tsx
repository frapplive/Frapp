import { useEffect, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { formatDay } from "@repo/formatting";
import { useViewerUserId } from "@repo/hooks";
import type { SearchDatePreset } from "@repo/hooks/chat-search-filters";
import {
  useConversationSearch,
  type ConversationSearchHit,
} from "@repo/hooks/use-conversation-search";
import { isDirectChannel, SIDE_PANE_WORDS } from "@repo/validation";
import { channelPath } from "../shell/places";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { emojiText } from "../ui/emoji";
import { EmptyPlace } from "../ui/empty-place";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { LitWords } from "../ui/lit";
import { requestJump } from "./jump-request";
import { useScreenChannel } from "./screen-channel";

/**
 * A search inside a conversation on the phone (#6993, the phone's half of
 * web's `SearchPane`, R15Messages), pushed over it from the header's
 * search: the field in the header's place, as the phone's own Search
 * screen has it (R10Phones), then web's chip and filters. It starts inside
 * this conversation, and turning the chip off searches every conversation
 * the member can read. Two filters, From and Date. Same structure, options
 * and words as web's (`SIDE_PANE_WORDS`).
 *
 * What it asks for and what the answer says are `useConversationSearch`,
 * which web and the phone share.
 *
 * A result in this conversation goes back to it and goes to the message
 * (`jump-request.ts`); one in another conversation opens that one at the
 * message, in this screen's place, so Back still leads to this one's.
 */
export function SearchScreen({ channelId }: { channelId: string }) {
  const router = useRouter();
  const { channel } = useScreenChannel(channelId);
  const viewerId = useViewerUserId();
  const search = useConversationSearch({ channelId, viewerId });

  // Said by hand: iOS has no live region.
  const { counted } = search;
  useEffect(() => {
    if (counted) AccessibilityInfo.announceForAccessibility(counted);
  }, [counted]);

  const direct = channel !== null && isDirectChannel(channel);
  const name = channel ? search.titleOf(channel) : "";

  const open = (hit: ConversationSearchHit) => {
    if (hit.channelId === channelId) {
      requestJump(channelId, hit.id);
      router.back();
    } else {
      router.replace(channelPath(hit.channelId, hit.id));
    }
  };

  let results: ReactNode;
  if (search.shows === "hint") {
    results = <EmptyLine line={search.line} />;
  } else if (search.shows === "none") {
    results = <EmptyPlace place="search" line={search.line} />;
  } else if (search.shows === "searching") {
    results = (
      <Skeleton label={SIDE_PANE_WORDS.searching}>
        <SkeletonRow />
        <SkeletonRow width="long" />
        <SkeletonRow width="short" />
      </Skeleton>
    );
  } else if (search.shows === "failed") {
    results = (
      <View style={styles.inset}>
        <ErrorCard
          title={SIDE_PANE_WORDS.searchFailed}
          error={search.error}
          retrying={search.retrying}
          onRetry={search.retry}
        />
      </View>
    );
  } else {
    results = (
      <View style={styles.inset}>
        <Text
          style={styles.count}
          // Said once, by the announcement above, unless the search stopped
          // early: then this is the only place that says so.
          importantForAccessibility={
            search.timedOut ? "auto" : "no-hide-descendants"
          }
          accessibilityElementsHidden={!search.timedOut}
        >
          {search.line}
        </Text>
        {search.hits.map((hit) => (
          <Pressable
            key={hit.id}
            accessibilityRole="button"
            onPress={() => open(hit)}
            style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
          >
            <Face
              name={hit.author}
              src={hit.avatar}
              tint={hit.tint}
              size="medium"
            />
            <View style={styles.hitText}>
              <View style={styles.hitHead}>
                <Text numberOfLines={1} style={styles.author}>
                  {emojiText(hit.author, "label")}
                </Text>
                <Text style={styles.day}>{formatDay(hit.createdAt)}</Text>
              </View>
              {hit.place ? (
                <Text numberOfLines={1} style={styles.place}>
                  {emojiText(hit.place, "small")}
                </Text>
              ) : null}
              <Text numberOfLines={3} style={styles.words}>
                <LitWords text={hit.text} words={search.words} />
              </Text>
            </View>
          </Pressable>
        ))}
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
              value={search.query}
              onChange={search.setQuery}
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
              pressed={search.here}
              onPress={search.toggleHere}
            />
          ) : null}
          <Picker size="small" label={SIDE_PANE_WORDS.from} {...search.from} />
          <Picker<SearchDatePreset>
            size="small"
            label={SIDE_PANE_WORDS.date}
            {...search.date}
          />
        </View>
        {search.days ? (
          <View style={styles.filterRow}>
            <DateField
              size="small"
              label={SIDE_PANE_WORDS.dateFrom}
              placeholder={SIDE_PANE_WORDS.dateFrom}
              value={search.days.from}
              onChange={search.days.setFrom}
            />
            <DateField
              size="small"
              label={SIDE_PANE_WORDS.dateTo}
              placeholder={SIDE_PANE_WORDS.dateTo}
              value={search.days.to}
              onChange={search.days.setTo}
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
