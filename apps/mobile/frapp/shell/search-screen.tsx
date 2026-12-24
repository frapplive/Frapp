import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  RESOURCES_WORDS,
  settingEntryById,
  useAskThreads,
  useCurrentUser,
  useFind,
  type FindKind,
  type FindResult,
} from "@repo/hooks";
import {
  SEARCH_WORDS,
  SHELL_WORDS,
  askAboutLabel,
  newCountLabel,
  nothingForLine,
  searchPlaceholder,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { readRecentChannels } from "@/lib/chat/last-channel";
import { useMayAsk } from "../ask/ask-access";
import { WithMark } from "../ask/wordmark";
import { openNewSetting } from "../settings/settings-list";
import { color, size, space, text, timing } from "../theme";
import { Chip } from "../ui/chip";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { asRoute } from "@/lib/href";
import {
  PLACE_PATHS,
  TABS,
  askThreadPath,
  channelPath,
  eventPath,
  isTabPath,
  personPath,
  resourceFilePath,
} from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/** Each kind's symbol, on its rows. */
const KIND_SYMBOLS: Record<FindKind["group"], SymbolName> = {
  Channels: "channel",
  Settings: "settings",
  Messages: "chat",
  Members: "profile",
  Events: "event",
  Documents: "document",
};

function Lead({ symbol }: { symbol: SymbolName }) {
  return <Symbol name={symbol} tint={color.textMuted} />;
}

/**
 * Search (R10Phones, "Search" and "Search, typed"; R15Shell for nothing
 * found): its own screen, opened from Chat. It is never empty: before
 * anything is typed it lists the channels opened last and the ones with
 * something new. A letter or two narrows the channels; from three letters
 * the chapter is searched, and the chips narrow the results to one kind.
 *
 * What it finds, and when it is looking, empty or failed, is `useFind`, the
 * same as web's search. A result opens the channel, message, member, event,
 * setting or file itself (falling back to its tab when an id is absent).
 *
 * A miss repeats the word and says what was looked through, with no
 * advice. Someone who may use Frapp Intelligence is offered the question as
 * the last row, so a search always leads somewhere. The board's Cancel beside
 * the field is the back arrow every pushed screen draws.
 */
export function SearchScreen() {
  const router = useRouter();
  const open = useShellNav();
  const { chapter, access, council } = useShellAccess();
  const askAccess = useMayAsk();
  const { startThread } = useAskThreads();
  const { chapterId } = useAuthSession();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;

  const [recentIds, setRecentIds] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void readRecentChannels(userId, chapterId).then((ids) => {
      if (live) setRecentIds(ids);
    });
    return () => {
      live = false;
    };
  }, [userId, chapterId]);
  const find = useFind({
    app: "phone",
    access,
    recentIds,
    debounceMs: timing.searchDebounce,
  });

  // A result opens its screen over the tabs with replace (a tab fallback is
  // reached by going down to them), so search is not left in the stack under
  // what it found.
  const openChannel = (channelId: string | null, messageId?: string | null) => {
    if (channelId) {
      router.replace(asRoute(channelPath(channelId, messageId ?? undefined)));
    } else {
      open(TABS.chat.path);
    }
  };
  const openResult = (result: FindResult) => {
    const target = result.target;
    if (target.type === "setting") {
      const entry = settingEntryById(target.settingId);
      if (entry) {
        openNewSetting(router, entry, { chapterFeatures: !council, open });
      }
    } else if (target.type === "channel") {
      openChannel(target.channelId);
    } else if (target.type === "message") {
      openChannel(target.channelId, target.messageId);
    } else if (target.type === "member") {
      // The member's card over the Directory (`memberPath`), taking
      // Search's place; yours is your Profile tab (#7546), gone down to
      // instead.
      const path = target.userId
        ? personPath(target.userId, userId)
        : PLACE_PATHS.directory;
      if (isTabPath(path)) open(path);
      else router.replace(asRoute(path));
    } else if (target.type === "event") {
      if (target.eventId) router.replace(asRoute(eventPath(target.eventId)));
      else open(PLACE_PATHS.calendar);
    } else if (target.type === "document") {
      router.replace(asRoute(resourceFilePath(target.documentId)));
    }
  };

  // The same door the Ask page opens by (#7427): the server has AI, the
  // chapter has it on and the member may use it. A council has none yet.
  const mayAsk = askAccess === "yes";
  const askAbout = () => {
    // The words go into the new thread's field.
    router.replace(askThreadPath(startThread({ words: find.letters })));
  };

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={SHELL_WORDS.chat}
          thing={SHELL_WORDS.search}
          field={
            <SearchField
              autoFocus
              onWash
              value={find.typed}
              onChange={find.setTyped}
              placeholder={searchPlaceholder(chapter?.name)}
            />
          }
        />
      }
    >
      {find.kinds.length > 1 ? (
        <View style={styles.chips}>
          <Chip
            label={SEARCH_WORDS.all}
            pressed={find.filter === "All"}
            onPress={find.showAll}
          />
          {find.kinds.map((kind) => (
            <Chip
              key={kind.group}
              label={kind.label}
              pressed={find.filter === kind.group}
              onPress={() => find.toggle(kind.group)}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.groups}>
        {find.recent.length > 0 ? (
          <View>
            <SectionHeader title={SEARCH_WORDS.recent} />
            <Group>
              {find.recent.map((channel) => (
                <Row
                  key={channel.id}
                  size="compact"
                  lead={<Lead symbol="channel" />}
                  title={channel.name ?? ""}
                  meta={find.categoryOf(channel) || undefined}
                  onOpen={() => openChannel(channel.id)}
                />
              ))}
            </Group>
          </View>
        ) : null}
        {find.unread.length > 0 ? (
          <View>
            <SectionHeader title={SEARCH_WORDS.unread} />
            <Group>
              {find.unread.map((channel) => {
                const count = find.newIn(channel.id);
                return (
                  <Row
                    key={channel.id}
                    size="compact"
                    emphasis="unread"
                    lead={<Lead symbol="channel" />}
                    title={channel.name ?? ""}
                    trailing={
                      count > 0 ? (
                        <Text style={styles.trailing}>
                          {newCountLabel(count)}
                        </Text>
                      ) : undefined
                    }
                    onOpen={() => openChannel(channel.id)}
                  />
                );
              })}
            </Group>
          </View>
        ) : null}
        {/* Over what was found, so a long list can't hide it. */}
        {find.failure ? (
          <ErrorCard
            title={SEARCH_WORDS.failed}
            error={find.failure.error}
            body={find.failure.line}
            retrying={find.failure.retrying}
            onRetry={find.failure.retry}
          />
        ) : null}
        {find.filesFailure ? (
          <ErrorCard
            title={RESOURCES_WORDS.cantLoad}
            error={find.filesFailure.error}
            retrying={find.filesFailure.retrying}
            onRetry={find.filesFailure.retry}
          />
        ) : null}
        {find.lettersMatches.length > 0 ? (
          <Group>
            {find.lettersMatches.map((channel) => (
              <Row
                key={channel.id}
                size="compact"
                lead={<Lead symbol="channel" />}
                title={channel.name ?? ""}
                meta={channel.category || undefined}
                onOpen={() => openChannel(channel.id)}
              />
            ))}
          </Group>
        ) : null}
        {find.kinds.map((kind) =>
          kind.rows.length === 0 ? null : (
            <View key={kind.group}>
              <SectionHeader title={kind.label} />
              <Group>
                {kind.rows.map((result) => (
                  <Row
                    key={result.id}
                    size={result.hint ? "base" : "compact"}
                    lead={<Lead symbol={KIND_SYMBOLS[kind.group]} />}
                    title={result.label}
                    meta={result.hint}
                    onOpen={() => openResult(result)}
                  />
                ))}
              </Group>
            </View>
          ),
        )}
        {find.waiting ? (
          <Text accessibilityLiveRegion="polite" style={styles.waiting}>
            {SEARCH_WORDS.searching}
          </Text>
        ) : null}
        {find.lookedIn !== null ? (
          <View style={styles.missed}>
            <Text style={styles.missedTitle}>
              {nothingForLine(find.letters)}
            </Text>
            <Text style={styles.missedLine}>{find.lookedIn}</Text>
          </View>
        ) : null}
        {mayAsk && !find.idle ? (
          <Group>
            <Row
              size="base"
              title={askAboutLabel(find.letters)}
              titleMark={
                <WithMark words={askAboutLabel(find.letters)} size="title" />
              }
              track="Ask about a search"
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
              onOpen={askAbout}
            />
          </Group>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  groups: { gap: space[4] },
  trailing: { ...text("meta"), color: color.textMuted },
  waiting: {
    ...text("label"),
    color: color.textMuted,
    textAlign: "center",
    paddingVertical: space[6],
  },
  missed: {
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[8],
  },
  missedTitle: { ...text("body", "semibold"), color: color.text },
  missedLine: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
