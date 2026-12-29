import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  RESOURCES_WORDS,
  settingEntryById,
  useCurrentUser,
  type FindKind,
  type FindResult,
  type useFind,
} from "@repo/hooks";
import { SEARCH_WORDS, newCountLabel } from "@repo/validation";
import { openNewSetting } from "../settings/settings-list";
import { settingsLinkPress } from "../settings/settings-rows";
import { color, space, text } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { NothingFound } from "@repo/ui/phone/empty-place";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import {
  PLACE_PATHS,
  TABS,
  channelPath,
  eventPath,
  personPath,
  resourceFilePath,
  settingsPageRoute,
} from "./places";
import { useShellAccess } from "./use-shell-access";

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
 * What a search finds, in the bar's open panel (`shell-panel.tsx`): with
 * nothing typed, the channels opened last and the ones with something new;
 * after a letter or two the channels that match; from three letters the
 * chapter, with chips that narrow it to one kind.
 *
 * What it finds, and when it is looking, empty or failed, is `useFind`, the
 * same as web's search. A result opens the channel, message, member, event,
 * setting or file itself (falling back to its tab when an id is absent). A
 * miss repeats the word and says what was looked through, with no advice.
 */
export function FindResults({
  find,
  open,
}: {
  find: ReturnType<typeof useFind>;
  /** Opens a path, by the shell's rule (`useShellNav`). */
  open: (path: string) => void;
}) {
  const router = useRouter();
  const { council } = useShellAccess();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;

  const openChannel = (channelId: string | null, messageId?: string | null) =>
    open(
      channelId
        ? channelPath(channelId, messageId ?? undefined)
        : TABS.chat.path,
    );
  const openResult = (result: FindResult) => {
    const target = result.target;
    if (target.type === "setting") {
      const entry = settingEntryById(target.settingId);
      if (entry) {
        openNewSetting(router, entry, { chapterFeatures: !council, open });
      }
    } else if (target.type === "settingsPage") {
      open(settingsPageRoute({ id: target.page }));
    } else if (target.type === "channel") {
      openChannel(target.channelId);
    } else if (target.type === "message") {
      openChannel(target.channelId, target.messageId);
    } else if (target.type === "member") {
      // The member's card over the Directory; yours is your Profile tab
      // (#7546).
      open(
        target.userId
          ? personPath(target.userId, userId)
          : PLACE_PATHS.directory,
      );
    } else if (target.type === "event") {
      open(target.eventId ? eventPath(target.eventId) : PLACE_PATHS.calendar);
    } else if (target.type === "document") {
      open(resourceFilePath(target.documentId, "find"));
    }
  };

  return (
    <View>
      {!find.idle && find.kinds.length > 1 ? (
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
                    {...(result.target.type === "settingsLink"
                      ? settingsLinkPress(result.target.link, open)
                      : { onOpen: () => openResult(result) })}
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
          <NothingFound
            query={find.letters}
            also={<Text style={styles.lookedIn}>{find.lookedIn}</Text>}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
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
  lookedIn: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
