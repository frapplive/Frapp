import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatDay } from "@repo/formatting";
import {
  memberLabel,
  useCategories,
  useChannelAccessOptions,
  useMemberDisplayNames,
  useNotificationLevel,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  describeChannelAccess,
  selectChannelAccessOptions,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import {
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import type { ScreenChannel } from "./screen-channel";

/**
 * A channel's details on the phone (#7038, the phone's half of web's
 * `DetailsPane`, R15Messages), at the top of its Members screen: what it is
 * for, then yours (how it notifies you, and whether it is pinned to the top
 * of your list), then the channel's (who can see it and post in it, its
 * category, when it was made and by whom). The words and their order are
 * web's (`SIDE_PANE_WORDS`), read through the same hooks.
 *
 * Yours save the moment they change (rulebook § 9). The channel's are read
 * here; changing a channel is its settings, which the new look doesn't have
 * yet (#6450), so no pencil is drawn, as on web.
 *
 * The roles a list names are an officer's to read (`channels:manage`), so
 * to anyone else a protected channel says "Only chosen roles".
 *
 * Web's strip of faces with "See all" isn't drawn: on the phone the members
 * follow straight under this, on the same screen.
 */
export function ChannelDetails({
  channel,
  canManage,
}: {
  channel: ScreenChannel;
  /** `channels:manage`: may read which roles a list names. */
  canManage: boolean;
}) {
  const channelId = channel.id;
  const { byId } = useMemberDisplayNames();

  // How it notifies you.
  const notify = useNotificationLevel(channelId, () =>
    toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
  );

  // Whether it is pinned to the top of your list.
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
  }).mutate;

  // The channel's own facts.
  const lists = channel.who_can_see != null || channel.who_can_post != null;
  const accessOptions = useChannelAccessOptions(canManage && lists);
  const options = useMemo(
    () => selectChannelAccessOptions(accessOptions.data),
    [accessOptions.data],
  );
  const access = (question: ChannelAccessQuestion) => {
    const list =
      question === "see" ? channel.who_can_see : channel.who_can_post;
    if (list == null) return CHANNEL_ACCESS_MODE_LABELS[question].everyone;
    return options.length > 0
      ? describeChannelAccess(list, question, options)
      : CHANNEL_ACCESS_MODE_LABELS[question].chosen;
  };
  const categories = useCategories();
  const category = Array.isArray(categories.data)
    ? (categories.data as { id: string; name: string }[]).find(
        (entry) => entry.id === channel.category_id,
      )
    : undefined;
  const madeDay = formatDay(channel.created_at);
  const maker = channel.created_by
    ? memberLabel(byId[channel.created_by], channel.created_by)
    : null;

  return (
    <View style={styles.details}>
      {channel.description ? (
        <Text style={styles.description} accessibilityLabel={channel.description}>
          {emojiText(channel.description, "label")}
        </Text>
      ) : null}
      <Group>
        <Row
          size="base"
          title={SIDE_PANE_WORDS.notifications}
          trailing={
            <Picker<ChannelNotificationPick>
              size="chip"
              label={SIDE_PANE_WORDS.notifications}
              placeholder={SIDE_PANE_WORDS.notifications}
              disabled={!notify.known}
              value={notify.picked}
              options={notify.levels}
              onChange={notify.pick}
            />
          }
        />
        <Row
          size="base"
          title={SIDE_PANE_WORDS.pinToTop}
          trailing={
            <Switch
              label={SIDE_PANE_WORDS.pinToTop}
              checked={pinnedIds.has(channelId)}
              disabled={!pinsKnown}
              onCheckedChange={(pinned) => setPinned({ channelId, pinned })}
            />
          }
        />
      </Group>

      <View>
        <SectionHeader title={SIDE_PANE_WORDS.theChannel} />
        <Group>
          <Fact label={SIDE_PANE_WORDS.whoCanSee} value={access("see")} />
          <Fact label={SIDE_PANE_WORDS.whoCanPost} value={access("post")} />
          <Fact
            label={SIDE_PANE_WORDS.category}
            value={category?.name ?? SIDE_PANE_WORDS.noCategory}
          />
          {madeDay ? (
            <Fact
              label={SIDE_PANE_WORDS.made}
              value={SIDE_PANE_WORDS.madeBy(madeDay, maker)}
            />
          ) : null}
        </Group>
      </View>
    </View>
  );
}

/** One thing about the channel: what it is, then its answer. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={styles.fact}
    >
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  details: { gap: space[3], paddingBottom: space[3] },
  description: {
    ...text("label"),
    color: color.text,
    paddingHorizontal: size.screenInset,
  },
  fact: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  // A third of the row, as web's fact rows give the label.
  factLabel: { width: "33%", ...text("meta"), color: color.textMuted },
  factValue: { flex: 1, ...text("label"), color: color.text },
});
