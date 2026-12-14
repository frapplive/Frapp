import { useMemo, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_LOOK_WORDS,
  CHAPTER_PROFILE_WORDS,
  DELETE_CHANNEL_LABEL,
  channelBackgroundPicker,
  channelDisplayPicker,
  channelAccessPills,
  channelCategoryPicker,
  channelDefaultLevelPicker,
  useCategories,
  useChannelAccessNames,
  useChannelAlbumRow,
  useChannelDetailsEdit,
  useChapterChatBackground,
  useChatBackground,
  useNotificationLevel,
  useRequestChatBackgroundPhotoUrl,
  useSetChannelBackground,
  useSetChannelDisplayLock,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import {
  CHANNEL_SETTINGS_COPY,
  SIDE_PANE_WORDS,
  channelAlbumLine,
  type ChannelNotificationPick,
} from "@repo/validation";
import { setChannelLocked } from "@repo/chat-core/density";
import { saveChatBackgroundPick } from "@/lib/chat/chat-background-photo";
import {
  setChannelDensity,
  useChannelDensityOverride,
  useChannelDisplayLocked,
  useChatDensity,
} from "@/lib/chat/chat-density";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { SavedField } from "../settings/saved-field";
import { TABS, channelPinnedPath } from "../shell/places";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { RolePills } from "./role-pills";
import type { ScreenChannel } from "./screen-channel";

/**
 * A channel's details on the phone (#7038, the phone's half of web's
 * `DetailsPane`, R15Messages), at the top of its Members screen: what it is
 * for, then yours (how it notifies you, and whether it is pinned to the top
 * of your list), then the channel's (who can see it and post in it, its
 * category). The words and their order are web's (`SIDE_PANE_WORDS`), read
 * through the same hooks.
 *
 * Whoever may manage channels changes the channel right here (#7833; Paul,
 * 12-13, Discord-style), as on web: its name and what it's for, who can see
 * and post as role pills with an X and a +, its category, its default
 * notifications, whether it's the chapter's default channel, whether it
 * counts in Activity, its photo album, and Delete, red and last. Each
 * change saves at once and offers Undo (Paul's pick, 12-13); typed text
 * saves on Done or on leaving the field.
 *
 * Everyone reads the pills, each in its role's colour (Paul's pick, 12-13,
 * replacing "role names are an officer's to read"). There's no "Made" row
 * (Paul, 12-13: not needed).
 *
 * Web's strip of faces with "See all" isn't drawn: on the phone the members
 * follow straight under this, on the same screen.
 */
export function ChannelDetails({
  channel,
  canManage,
  canLockDisplay = false,
  canSetBackground = false,
}: {
  channel: ScreenChannel;
  /** `channels:manage`: may change the channel here. */
  canManage: boolean;
  /** May set Always formal (`canSetChannelDisplayLock`). */
  canLockDisplay?: boolean;
  /** May set the channel's own background (`canSetChannelBackground`). */
  canSetBackground?: boolean;
}) {
  const channelId = channel.id;
  // The audit log is Frapp's own: read here, never changed (#3909).
  const editing = canManage && channel.is_audit_log !== true;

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

  // The channel's own, changed in place by whoever may.
  const edit = useChannelDetailsEdit(channel, toast);
  const see = edit.shown("who_can_see");
  const post = edit.shown("who_can_post");
  const lists = takesChannelAccessLists(channel);
  const names = useChannelAccessNames(
    channelId,
    canManage,
    see !== null || post !== null || editing,
  );
  const categories = useCategories();
  const categoryRows = useMemo(
    () =>
      Array.isArray(categories.data)
        ? (categories.data as { id: string; name: string }[])
        : [],
    [categories.data],
  );
  const categoryId = edit.shown("category_id");
  const categoryPicker = channelCategoryPicker(categoryRows, categoryId);
  const category = categoryRows.find((entry) => entry.id === categoryId);
  const [deleting, setDeleting] = useState(false);

  const changesLists = editing && lists;
  const access = (question: ChannelAccessQuestion) => {
    const list = question === "see" ? see : post;
    const field = question === "see" ? "who_can_see" : "who_can_post";
    const label =
      question === "see"
        ? SIDE_PANE_WORDS.whoCanSee
        : SIDE_PANE_WORDS.whoCanPost;
    if (!lists && list === null) {
      return (
        <Fact
          label={label}
          value={
            question === "see"
              ? CHANNEL_SETTINGS_COPY.privateSee
              : CHANNEL_SETTINGS_COPY.privatePost
          }
        />
      );
    }
    const pills = channelAccessPills(list, names.options);
    return (
      <Fact
        label={label}
        // Read only, the row is read out as one: what it is, then the roles.
        spoken={
          changesLists
            ? undefined
            : list === null
              ? CHANNEL_ACCESS_MODE_LABELS[question].everyone
              : pills.map((pill) => pill.name).join(", ")
        }
      >
        <RolePills
          question={question}
          everyone={list === null}
          pills={pills}
          options={names.options}
          disabled={edit.busy}
          onChange={
            changesLists ? (next) => void edit.change(field, next) : undefined
          }
        />
      </Fact>
    );
  };

  const description = edit.shown("description");
  return (
    <View style={styles.details}>
      {editing ? (
        <View style={styles.fields}>
          <SavedField
            label={CHANNEL_SETTINGS_COPY.name}
            value={edit.shown("name")}
            required
            maxLength={80}
            onSave={async (next) =>
              (await edit.change("name", next, { quiet: true }))
                ? true
                : CHANNEL_EDIT_WORDS.failed
            }
          />
          <SavedField
            label={CHANNEL_SETTINGS_COPY.description}
            value={description ?? ""}
            maxLength={500}
            placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
            onSave={async (next) =>
              (await edit.change("description", next, { quiet: true }))
                ? true
                : CHANNEL_EDIT_WORDS.failed
            }
          />
        </View>
      ) : description ? (
        <Text style={styles.description} accessibilityLabel={description}>
          {emojiText(description, "label")}
        </Text>
      ) : null}
      <Group>
        <Row
          size="base"
          title={SIDE_PANE_WORDS.notifications}
          meta={notify.mutedLabel ?? undefined}
          trailing={
            <View style={styles.trailing}>
              {notify.mutedLabel ? (
                <LinkButton
                  size="meta"
                  label={CHANNEL_EDIT_WORDS.unmute}
                  onPress={notify.unmute}
                />
              ) : null}
              <Picker<ChannelNotificationPick>
                size="chip"
                label={SIDE_PANE_WORDS.notifications}
                placeholder={
                  notify.mutedLabel
                    ? CHANNEL_EDIT_WORDS.muted
                    : SIDE_PANE_WORDS.notifications
                }
                disabled={!notify.known}
                value={notify.picked}
                options={notify.levels}
                onChange={notify.pick}
              />
            </View>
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
        <DisplayRows channelId={channelId} canLock={canLockDisplay} />
        {canSetBackground ? <BackgroundRow channelId={channelId} /> : null}
      </Group>

      <View>
        <SectionHeader title={SIDE_PANE_WORDS.theChannel} />
        <Group>
          {access("see")}
          {access("post")}
          {editing ? (
            <Fact label={SIDE_PANE_WORDS.category} center>
              <Picker<string>
                size="chip"
                label={SIDE_PANE_WORDS.category}
                disabled={edit.busy}
                value={categoryPicker.value}
                options={categoryPicker.options}
                onChange={(next) =>
                  void edit.change("category_id", categoryPicker.saved(next))
                }
              />
            </Fact>
          ) : (
            <Fact
              label={SIDE_PANE_WORDS.category}
              value={category?.name ?? SIDE_PANE_WORDS.noCategory}
            />
          )}
        </Group>
      </View>

      {editing ? (
        <>
          <ChannelSettingsGroup channel={channel} edit={edit} see={see} />
          <View style={styles.danger}>
            <Button
              size="base"
              variant="quietDanger"
              symbol="delete"
              label={DELETE_CHANNEL_LABEL}
              onPress={() => setDeleting(true)}
            />
          </View>
          <DeleteChannelDialog
            channel={deleting ? channel : null}
            onClose={() => setDeleting(false)}
            onDeleted={() => router.dismissTo(TABS.chat.path)}
          />
        </>
      ) : null}
    </View>
  );
}

/**
 * The channel's settings an officer changes from its details: its default
 * notifications, the chapter's default channel, Activity, its photo album,
 * and its pins, as web's group. Each saves the same way, with Undo.
 */
function ChannelSettingsGroup({
  channel,
  edit,
  see,
}: {
  channel: ScreenChannel;
  edit: ReturnType<typeof useChannelDetailsEdit>;
  see: string[] | null;
}) {
  const album = useChannelAlbumRow(channel.id, see);
  const levelPicker = channelDefaultLevelPicker(
    channel,
    edit.shown("default_notification_level"),
  );
  const albumLine = channelAlbumLine({
    following: album.following,
    open: album.open,
    albumTitle: album.album?.title ?? null,
  });
  return (
    <View>
      <SectionHeader title={CHANNEL_EDIT_WORDS.settings} />
      <Group>
        <Row
          size="large"
          title={CHANNEL_EDIT_WORDS.defaultNotifications}
          meta={CHANNEL_SETTINGS_COPY.defaultsFootnote}
          trailing={
            <Picker<string>
              size="chip"
              label={CHANNEL_EDIT_WORDS.defaultNotifications}
              disabled={edit.busy}
              value={levelPicker.value}
              options={levelPicker.options}
              onChange={(next) =>
                void edit.change(
                  "default_notification_level",
                  levelPicker.saved(next),
                )
              }
            />
          }
        />
        <Row
          size="large"
          title={CHANNEL_EDIT_WORDS.defaultChannel}
          meta={CHANNEL_SETTINGS_COPY.defaultChannelLine}
          trailing={
            <Switch
              label={CHANNEL_EDIT_WORDS.defaultChannel}
              checked={edit.shown("is_default")}
              disabled={edit.busy}
              onCheckedChange={(next) => void edit.change("is_default", next)}
            />
          }
        />
        <Row
          size="large"
          title={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
          meta={CHANNEL_SETTINGS_COPY.leaveOutOfActivityLine}
          trailing={
            <Switch
              label={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
              checked={edit.shown("activity_excluded")}
              disabled={edit.busy}
              onCheckedChange={(next) =>
                void edit.change("activity_excluded", next)
              }
            />
          }
        />
        {album.shown ? (
          <Row
            size="large"
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            meta={albumLine ?? undefined}
            trailing={
              <Switch
                label={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
                checked={album.following}
                disabled={album.busy}
                onCheckedChange={(next) =>
                  void album.set(next).then((error) => {
                    if (error)
                      toast({ line: CHANNEL_SETTINGS_COPY.photoAlbumFailed });
                  })
                }
              />
            }
          />
        ) : null}
        <Row
          size="base"
          title={CHANNEL_EDIT_WORDS.pinnedMessages}
          trailing={
            <LinkButton
              size="meta"
              label={SIDE_PANE_WORDS.seeAll}
              onPress={() => router.push(channelPinnedPath(channel.id))}
            />
          }
        />
      </Group>
    </View>
  );
}

/**
 * Display (#3787): this channel's density on this phone, then Always formal
 * for whoever may set it, as web's details pane. In an Always-formal
 * channel the pick is shown but can't be made, and says why.
 */
function DisplayRows({
  channelId,
  canLock,
}: {
  channelId: string;
  canLock: boolean;
}) {
  const fallback = useChatDensity();
  const override = useChannelDensityOverride(channelId);
  const locked = useChannelDisplayLocked(channelId);
  const display = channelDisplayPicker({
    fallback,
    override,
    locked,
    here: "phone",
  });
  return (
    <>
      <Row
        size="large"
        title={CHANNEL_LOOK_WORDS.display}
        meta={display.meta}
        trailing={
          <Picker<string>
            size="chip"
            label={CHANNEL_LOOK_WORDS.display}
            placeholder={CHANNEL_LOOK_WORDS.alwaysFormal}
            disabled={display.disabled}
            value={display.value}
            options={display.options}
            onChange={(next) =>
              setChannelDensity(channelId, display.saved(next))
            }
          />
        }
      />
      {canLock ? (
        <AlwaysFormalRow channelId={channelId} locked={locked} />
      ) : null}
    </>
  );
}

/** Always formal (#3787), for the channel's creator or an officer. */
function AlwaysFormalRow({
  channelId,
  locked,
}: {
  channelId: string;
  locked: boolean;
}) {
  const setLock = useSetChannelDisplayLock();
  return (
    <Row
      size="large"
      title={CHANNEL_LOOK_WORDS.alwaysFormal}
      meta={CHANNEL_LOOK_WORDS.alwaysFormalLine}
      trailing={
        <Switch
          label={CHANNEL_LOOK_WORDS.alwaysFormal}
          checked={locked}
          disabled={setLock.isPending}
          onCheckedChange={(next) =>
            setLock.mutate(
              { id: channelId, locked: next },
              {
                onSuccess: () => setChannelLocked(channelId, next),
                onError: () =>
                  toast({ line: CHANNEL_LOOK_WORDS.alwaysFormalFailed }),
              },
            )
          }
        />
      }
    />
  );
}

/**
 * Background (#4031): the channel's own, or the chapter default, for
 * whoever manages channels, as web's details pane. A pick saves at once;
 * Photo opens the library and uploads the one picked, and once a photo is
 * set Replace photo picks another, as the chapter default's page does. A
 * save that fails says why and the pick goes back.
 */
function BackgroundRow({ channelId }: { channelId: string }) {
  const read = useChatBackground(channelId);
  const chapterDefault = useChapterChatBackground();
  const set = useSetChannelBackground();
  const requestPhotoUrl = useRequestChatBackgroundPhotoUrl();
  const { isOffline } = useConnection();
  const [picking, setPicking] = useState<string | null>(null);
  const picker = channelBackgroundPicker({
    channel: read.data,
    chapterDefault: chapterDefault.data,
    now: new Date(),
  });
  const pick = async (value: string) => {
    setPicking(value);
    const result = await saveChatBackgroundPick(picker.saved(value), {
      requestPhotoUrl: ({ filename, contentType }) =>
        requestPhotoUrl.mutateAsync({
          scope: "channel",
          filename,
          contentType,
        }),
      save: ({ background, storagePath }) =>
        set.mutateAsync({ channelId, background, storagePath }),
    });
    setPicking(null);
    if (result.status === "refused") toast({ line: result.reason });
  };
  return (
    <>
      <Row
        size="large"
        title={CHANNEL_LOOK_WORDS.background}
        meta={CHANNEL_LOOK_WORDS.backgroundLine}
        trailing={
          <Picker<string>
            size="chip"
            label={CHANNEL_LOOK_WORDS.background}
            placeholder={CHANNEL_LOOK_WORDS.background}
            disabled={isOffline || picking !== null || picker.value === null}
            value={picking ?? picker.value}
            options={picker.options}
            onChange={(next) => void pick(next)}
          />
        }
      />
      {/* The picker only answers a change, so picking Photo again over a
          photo does nothing: a new one comes from here. */}
      {picker.value === "photo" ? (
        <Row
          title={CHAPTER_PROFILE_WORDS.photo}
          trailing={
            <Button
              size="base"
              label={CHAPTER_PROFILE_WORDS.replacePhoto}
              pending={picking !== null}
              unmet={isOffline ? CHAPTER_PROFILE_WORDS.offline : null}
              onPress={() => void pick("photo")}
            />
          }
        />
      ) : null}
    </>
  );
}

/**
 * One thing about the channel: what it is, then its answer. Words, or
 * anything read only with `spoken`, are read out as one ("Category,
 * General"); controls are left to be reached one by one.
 */
function Fact({
  label,
  value,
  spoken,
  center = false,
  children,
}: {
  label: string;
  /** The answer in words. */
  value?: string;
  /** What a screen reader hears for `children` that only read. */
  spoken?: string;
  /** A control answers it: centred on the row, not on the label's line. */
  center?: boolean;
  children?: ReactNode;
}) {
  const row: ViewStyle[] = [styles.fact];
  if (center) row.push(styles.factCenter);
  const said = value ?? spoken;
  return (
    <View
      accessible={said !== undefined}
      accessibilityLabel={said !== undefined ? `${label}, ${said}` : undefined}
      style={row}
    >
      <Text style={styles.factLabel}>{label}</Text>
      <View style={styles.factAnswer}>
        {value !== undefined ? (
          <Text style={styles.factValue}>{value}</Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  details: { gap: space[3], paddingBottom: space[3] },
  fields: { gap: space[3], paddingHorizontal: size.screenInset },
  description: {
    ...text("label"),
    color: color.text,
    paddingHorizontal: size.screenInset,
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fact: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  factCenter: { alignItems: "center" },
  // A third of the row, as web's fact rows give the label.
  factLabel: {
    width: "33%",
    ...text("meta"),
    color: color.textMuted,
    paddingTop: space[1],
  },
  factAnswer: { flex: 1, flexDirection: "row" },
  factValue: { flex: 1, ...text("label"), color: color.text },
  danger: { paddingHorizontal: size.screenInset, alignItems: "flex-start" },
});
