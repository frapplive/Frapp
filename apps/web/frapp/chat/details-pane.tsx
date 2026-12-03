"use client";

import { useMemo } from "react";
import { formatDay } from "@repo/formatting";
import {
  memberLabel,
  useCategories,
  useChannelAccessOptions,
  useChannelMembers,
  useChannelNotificationPreferences,
  useMemberDisplayNames,
  useSetChannelNotificationLevel,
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
  CHANNEL_DEFAULT_LEVEL_LABELS,
  channelLevelSource,
  CHAT_NOTIFICATION_LEVELS,
  FOLLOW_MY_SETTING_LABEL,
  followMySettingDescription,
  selectedChannelPick,
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { Face } from "../ui/face";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker, type PickerOption } from "../ui/picker";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/** How many faces stand for the members before "and 41 more". */
const FACES_SHOWN = 6;

const SETTING_ROW_CLASS =
  "fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2 fr:first:border-t-0";
const FACT_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-baseline fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2.5 fr:first:border-t-0";
const SECTION_CLASS =
  "fr:m-0 fr:flex fr:items-baseline fr:gap-1.5 fr:px-1 fr:text-label fr:font-semibold fr:text-text-muted";

/**
 * A channel's details (R15Messages), from the three dots in its header:
 * what it is for, then yours (how it notifies you, and whether it is pinned
 * to the top of your list), then the channel's (who can see it and post in
 * it, its category, when it was made and by whom), then who is in it.
 *
 * Yours save the moment they change (rulebook § 9). The channel's are read
 * here; changing a channel is its settings, which the new look doesn't have
 * yet (#6450), so the board's pencil isn't drawn.
 *
 * The roles a list names are an officer's to read (`channels:manage`), so
 * to anyone else a protected channel says "Only chosen roles".
 */
export function DetailsPane({
  channel,
  canManage,
  onSeeMembers,
  onClose,
  back,
}: {
  channel: ChatChannel;
  /** `channels:manage`: may read which roles a list names. */
  canManage: boolean;
  /** Opens Members in this pane's place. */
  onSeeMembers: () => void;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const channelId = channel.id;
  const title = `# ${channel.name}`;
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();

  // How it notifies you.
  const preferences = useChannelNotificationPreferences();
  const preference = preferences.data?.find(
    (row) => row.channel_id === channelId,
  );
  const source = preference ? channelLevelSource(preference) : undefined;
  const setLevel = useSetChannelNotificationLevel().mutate;
  const levels = useMemo<PickerOption<ChannelNotificationPick>[]>(() => {
    const options: PickerOption<ChannelNotificationPick>[] =
      CHAT_NOTIFICATION_LEVELS.map((level) => ({
        value: level,
        label: CHANNEL_DEFAULT_LEVEL_LABELS[level],
      }));
    // Offered only where the server says where a level came from.
    return preference && source !== undefined
      ? [
          {
            value: "follow",
            label: FOLLOW_MY_SETTING_LABEL,
            detail: followMySettingDescription(preference.level, source),
          },
          ...options,
        ]
      : options;
  }, [preference, source]);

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

  const members = useChannelMembers(channelId);
  const people = members.data ?? [];

  return (
    <Pane width={back ? "fill" : "side"} aria-label={SIDE_PANE_WORDS.details}>
      <PaneHeader
        compact
        title={title}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:px-3.5 fr:pb-4">
        <div className="fr:flex fr:flex-col fr:gap-3">
          {channel.description ? (
            <p className="fr:m-0 fr:px-1 fr:text-label fr:break-words fr:text-text">
              {channel.description}
            </p>
          ) : null}
          <Group>
            <div role="listitem" className={SETTING_ROW_CLASS}>
              <span className="fr:text-label fr:font-medium">
                {SIDE_PANE_WORDS.notifications}
              </span>
              <Picker
                size="small"
                align="end"
                label={SIDE_PANE_WORDS.notifications}
                disabled={!preference}
                value={
                  preference
                    ? selectedChannelPick(preference.level, source)
                    : null
                }
                placeholder={SIDE_PANE_WORDS.notifications}
                options={levels}
                onChange={(level) =>
                  setLevel(
                    { channelId, level },
                    {
                      onError: () =>
                        toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
                    },
                  )
                }
              />
            </div>
            <div role="listitem" className={SETTING_ROW_CLASS}>
              <span className="fr:text-label fr:font-medium">
                {SIDE_PANE_WORDS.pinToTop}
              </span>
              <Switch
                label={SIDE_PANE_WORDS.pinToTop}
                checked={pinnedIds.has(channelId)}
                disabled={!pinsKnown}
                onCheckedChange={(pinned) => setPinned({ channelId, pinned })}
              />
            </div>
          </Group>

          <h2 className={SECTION_CLASS}>{SIDE_PANE_WORDS.theChannel}</h2>
          <Group role="group" aria-label={SIDE_PANE_WORDS.theChannel}>
            <dl className="fr:m-0">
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
            </dl>
          </Group>

          {members.data ? (
            <>
              <h2 className={SECTION_CLASS}>
                {SIDE_PANE_WORDS.members}
                <span className="fr:font-regular fr:text-text-faint">
                  {people.length}
                </span>
              </h2>
              <div className="fr:flex fr:items-center fr:gap-3 fr:px-1">
                <span className="fr:flex fr:-space-x-1.5" aria-hidden="true">
                  {people.slice(0, FACES_SHOWN).map((member) => (
                    <Face
                      key={member.user_id}
                      name={memberLabel(byId[member.user_id], member.user_id)}
                      src={avatarFor(member.user_id)}
                      tint={avatarTintFor(member.user_id)}
                      size="small"
                    />
                  ))}
                </span>
                {people.length > FACES_SHOWN ? (
                  <span className="fr:text-meta fr:text-text-muted">
                    {SIDE_PANE_WORDS.andMore(people.length - FACES_SHOWN)}
                  </span>
                ) : null}
                <LinkButton
                  size="meta"
                  onClick={onSeeMembers}
                  className="fr:ml-auto"
                >
                  {SIDE_PANE_WORDS.seeAll}
                </LinkButton>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Pane>
  );
}

/** One thing about the channel: what it is, then its answer. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={FACT_ROW_CLASS}>
      <dt className="fr:w-1/3 fr:shrink-0 fr:text-meta fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:min-w-0 fr:text-label fr:break-words">
        {value}
      </dd>
    </div>
  );
}
