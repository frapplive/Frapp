import { failureLine } from "@repo/hooks/error-copy";
import { onFirstTry } from "@repo/hooks/first-try";
import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_LOOK_WORDS,
  CHAPTER_CHAT_WORDS,
  CHAPTER_PROFILE_WORDS,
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
  useChatReports,
  useMemberDisplayNames,
  useNotificationLevel,
  usePermissionList,
  useRequestChatBackgroundPhotoUrl,
  useSetChannelBackground,
  useSetChannelDisplayLock,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
  CHANNEL_NAME_MAX,
  CHANNEL_DESCRIPTION_MAX,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  channelAccessSummaryLine,
  matchesCategoryAccess,
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { chatToolAccess } from "@repo/hooks/chapter-chat-model";
import {
  CHANNEL_SETTINGS_COPY,
  LINKS_PANE_WORDS,
  OFFLINE_WORD,
  SIDE_PANE_WORDS,
  categoryAccessStatus,
  channelAlbumLine,
  matchCategoryLabel,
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
import { AboutMark } from "../ui/about-mark";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Skeleton, SkeletonControl } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { SavedField } from "../settings/saved-field";
import { channelLinksPath, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { RolePills } from "./role-pills";
import type { ScreenChannel } from "./screen-channel";
import { Fact } from "./fact";
import { NotificationSheet } from "./notification-sheet";

const TELL_SAVED = tellNoticeAs("channel-details: edit");

/**
 * A channel's details on the phone (#7038, the phone's half of web's
 * `apps/web/frapp/chat/details-pane.tsx`, R15Messages), on its own screen
 * (`channel-details-screen.tsx`): what it is for, then where to go from it (its
 * Reports, for whoever reviews them), then yours (how it notifies you, a
 * mute for a while, and whether it is pinned to the top of your list), then
 * the channel's (who can see it and post in it, its category, and whether
 * those still match the category). The words and their order are web's
 * (`SIDE_PANE_WORDS`), read through the same hooks. Web's Links row has no
 * phone screen yet, so the phone has none.
 *
 * Whoever may manage channels changes the channel right here (#7833; Paul,
 * 12-13, Discord-style), as on web: its name and what it's for, who can see
 * and post as role pills with an X and a +, its category, putting it back on
 * its category's access, its default notifications, whether it's the
 * chapter's default channel, whether it counts in Activity, and its photo
 * album. Each change saves at once and offers Undo (Paul's pick, 12-13);
 * typed text saves on Done or on leaving the field. Delete and Pinned
 * messages are in the channel's ⋯ menu and its row's long press (#7899 rows
 * 6, 19). What a setting means is a small symbol whose words show on a tap
 * (`AboutMark`), not a caption under it (#7899 row 18).
 *
 * Everyone reads the pills, each in its role's colour (Paul's pick, 12-13,
 * replacing "role names are an officer's to read"). There's no "Made" row
 * (Paul, 12-13: not needed).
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
  const notify = useNotificationLevel(channelId, (error) =>
    errorToast({
      line: failureLine(error, SIDE_PANE_WORDS.notificationsFailed),
      track: "channel-details: notifications failed",
    }),
  );
  // One control for it, the sheet a row's long press opens (#7833).
  const [notifying, setNotifying] = useState(false);

  // Whether it is pinned to the top of your list.
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: (error) =>
      errorToast({
        line: failureLine(error, SIDE_PANE_WORDS.pinToTopFailed),
        track: "channel-details: pin to top failed",
      }),
  }).mutate;

  // The channel's own, changed in place by whoever may.
  const edit = useChannelDetailsEdit(channel, TELL_SAVED);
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
  // The channel's category isn't read yet, so its two rows stand as bars.
  const categoryComing = categoryId !== null && onFirstTry(categories);
  const category = categoryRows.find((entry) => entry.id === categoryId) as
    CategoryRow | undefined;
  const matches =
    lists && category ? matchesCategoryAccess(see, post, category) : null;
  // The chat reports the API shows whoever reviews them
  // (`chat-report.controller.ts`: members:view and channels:manage).
  const { reviews } = chatToolAccess(usePermissionList());
  const reports = useChatReports("open", channelId, reviews);
  const nav = useShellNav();

  const { byId } = useMemberDisplayNames();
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
    const pills = channelAccessPills(list, names.options, byId);
    // A private channel made read-only before #3722 kept the roles that
    // could post there; the pills' Open to everyone is only for channels
    // that take lists, so it opens to everyone in it from here (today's
    // "Let everyone in it post"). It can't be narrowed.
    const letEveryonePost =
      question === "post" && editing && !lists && list !== null;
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
          coming={names.coming}
          disabled={edit.busy}
          summary={
            changesLists
              ? channelAccessSummaryLine(
                  question,
                  list,
                  names.options,
                  names.known,
                )
              : undefined
          }
          onChange={
            changesLists ? (next) => void edit.change(field, next) : undefined
          }
        />
        {letEveryonePost ? (
          <LinkButton
            size="meta"
            label={CHANNEL_SETTINGS_COPY.letEveryonePost}
            disabled={edit.busy}
            onPress={() =>
              void edit.change("who_can_post", null, { undo: false })
            }
          />
        ) : null}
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
            maxLength={CHANNEL_NAME_MAX}
            onSave={async (next) =>
              (await edit.change("name", next, { quiet: true }))
                ? true
                : CHANNEL_EDIT_WORDS.failed
            }
          />
          <SavedField
            label={CHANNEL_SETTINGS_COPY.description}
            value={description ?? ""}
            maxLength={CHANNEL_DESCRIPTION_MAX}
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
          lead={<Symbol name="link" size="small" tint={color.textMuted} />}
          title={LINKS_PANE_WORDS.links}
          trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
          onOpen={() => nav(channelLinksPath(channelId))}
        />
      </Group>
      {reviews ? (
        <Group>
          <Row
            size="base"
            lead={<Symbol name="report" size="small" tint={color.textMuted} />}
            title={CHANNEL_EDIT_WORDS.reports}
            meta={
              reports.data !== undefined
                ? CHAPTER_CHAT_WORDS.openReports(reports.data.length)
                : undefined
            }
            metaComing={onFirstTry(reports)}
            trailing={
              <Symbol name="open" size="small" tint={color.textFaint} />
            }
            onOpen={() =>
              nav(
                settingsPageRoute(
                  { id: "chapter-chat" },
                  { view: "reports", item: channelId },
                ),
              )
            }
          />
        </Group>
      ) : null}
      <Group>
        <Row
          size="base"
          title={SIDE_PANE_WORDS.notifications}
          meta={notify.shownLabel ?? undefined}
          metaComing={notify.coming}
          onOpen={notify.known ? () => setNotifying(true) : undefined}
        />
        <NotificationSheet
          open={notifying}
          state={notify}
          onClose={() => setNotifying(false)}
          onPick={notify.pick}
          onMute={notify.muteFor}
          onUnmute={notify.unmute}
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
          {categoryComing ? (
            <Fact
              label={SIDE_PANE_WORDS.category}
              spoken={CHANNEL_EDIT_WORDS.categoryLoading}
              center
            >
              <Skeleton label={CHANNEL_EDIT_WORDS.categoryLoading}>
                <SkeletonControl size="chip" />
              </Skeleton>
            </Fact>
          ) : editing ? (
            <Fact label={SIDE_PANE_WORDS.category} center>
              <Picker<string>
                size="small"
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
          {categoryComing && lists ? (
            <Fact label={CHANNEL_SETTINGS_COPY.access} center>
              <SkeletonControl size="chip" />
            </Fact>
          ) : category && matches !== null ? (
            <Fact label={CHANNEL_SETTINGS_COPY.access} center>
              <View style={styles.trailing}>
                <StatusSymbol
                  {...categoryAccessStatus(category.name, matches)}
                />
                {editing && !matches ? (
                  <LinkButton
                    track="channel-details: match category label"
                    size="meta"
                    label={matchCategoryLabel(category.name)}
                    disabled={edit.busy}
                    onPress={() => void edit.matchCategory(category)}
                  />
                ) : null}
              </View>
            </Fact>
          ) : null}
        </Group>
      </View>

      {editing ? (
        <ChannelSettingsGroup channel={channel} edit={edit} see={see} />
      ) : null}
    </View>
  );
}

/** A category as Details reads it: its name and who can see and post. */
type CategoryRow = {
  id: string;
  name: string;
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
};

/**
 * A setting's control with what it means beside it, as a symbol whose
 * words show on a tap (#7899 row 18): a lock when it can't be changed right
 * now. Web's `SettingRow` `about`.
 */
function WithAbout({
  about,
  locked = false,
  children,
}: {
  about: string | null | undefined;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.trailing}>
      {about ? (
        <AboutMark word={about} mark={locked ? "lock" : "about"} />
      ) : null}
      {children}
    </View>
  );
}

/**
 * The channel's settings an officer changes from its details: its default
 * notifications, the chapter's default channel, Activity and its photo
 * album, as web's group. Each saves the same way, with Undo.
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
          size="base"
          title={CHANNEL_EDIT_WORDS.defaultNotifications}
          trailing={
            <WithAbout about={CHANNEL_SETTINGS_COPY.defaultsFootnote}>
              <Picker<string>
                size="small"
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
            </WithAbout>
          }
        />
        <Row
          size="base"
          title={CHANNEL_EDIT_WORDS.defaultChannel}
          trailing={
            <WithAbout about={CHANNEL_SETTINGS_COPY.defaultChannelLine}>
              <Switch
                label={CHANNEL_EDIT_WORDS.defaultChannel}
                checked={edit.shown("is_default")}
                disabled={edit.busy}
                onCheckedChange={(next) => void edit.change("is_default", next)}
              />
            </WithAbout>
          }
        />
        <Row
          size="base"
          title={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
          trailing={
            <WithAbout about={CHANNEL_SETTINGS_COPY.leaveOutOfActivityLine}>
              <Switch
                label={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
                checked={edit.shown("activity_excluded")}
                disabled={edit.busy}
                onCheckedChange={(next) =>
                  void edit.change("activity_excluded", next)
                }
              />
            </WithAbout>
          }
        />
        {album.shown || album.coming ? (
          <Row
            size="base"
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            trailing={
              album.coming ? (
                <SkeletonControl size="chip" />
              ) : (
                <WithAbout about={albumLine}>
                  <Switch
                    label={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
                    checked={album.following}
                    disabled={album.busy}
                    onCheckedChange={(next) =>
                      void album.set(next).then((error) => {
                        if (error)
                          errorToast({
                            line: failureLine(
                              error,
                              CHANNEL_SETTINGS_COPY.photoAlbumFailed,
                            ),
                            track: "channel-details: photo album failed",
                          });
                      })
                    }
                  />
                </WithAbout>
              )
            }
          />
        ) : null}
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
        size="base"
        title={CHANNEL_LOOK_WORDS.display}
        trailing={
          <WithAbout about={display.meta} locked={display.disabled}>
            <Picker<string>
              size="small"
              label={CHANNEL_LOOK_WORDS.display}
              placeholder={CHANNEL_LOOK_WORDS.alwaysFormal}
              disabled={display.disabled}
              value={display.value}
              options={display.options}
              onChange={(next) =>
                setChannelDensity(channelId, display.saved(next))
              }
            />
          </WithAbout>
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
      size="base"
      title={CHANNEL_LOOK_WORDS.alwaysFormal}
      trailing={
        <WithAbout about={CHANNEL_LOOK_WORDS.alwaysFormalLine}>
          <Switch
            label={CHANNEL_LOOK_WORDS.alwaysFormal}
            checked={locked}
            disabled={setLock.isPending}
            onCheckedChange={(next) =>
              setLock.mutate(
                { id: channelId, locked: next },
                {
                  onSuccess: () => setChannelLocked(channelId, next),
                  onError: (error) =>
                    errorToast({
                      line: failureLine(
                        error,
                        CHANNEL_LOOK_WORDS.alwaysFormalFailed,
                      ),
                      track: "channel-details: always formal failed",
                    }),
                },
              )
            }
          />
        </WithAbout>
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
    if (result.status === "refused")
      errorToast({
        line: result.reason,
        track: "channel-details: result reason",
      });
  };
  return (
    <>
      <Row
        size="base"
        title={CHANNEL_LOOK_WORDS.background}
        trailing={
          <WithAbout about={CHANNEL_LOOK_WORDS.backgroundLine}>
            {onFirstTry(read) || onFirstTry(chapterDefault) ? (
              <SkeletonControl size="picker" />
            ) : (
              <Picker<string>
                size="small"
                label={CHANNEL_LOOK_WORDS.background}
                placeholder={CHANNEL_LOOK_WORDS.background}
                disabled={
                  isOffline || picking !== null || picker.value === null
                }
                value={picking ?? picker.value}
                options={picker.options}
                onChange={(next) => void pick(next)}
              />
            )}
          </WithAbout>
        }
      />
      {/* The picker only answers a change, so picking Photo again over a
          photo does nothing: a new one comes from here. */}
      {picker.value === "photo" ? (
        <Row
          title={CHAPTER_PROFILE_WORDS.photo}
          trailing={
            <Button
              size="small"
              label={CHAPTER_PROFILE_WORDS.replacePhoto}
              pending={picking !== null}
              unmet={isOffline ? OFFLINE_WORD : null}
              onPress={() => void pick("photo")}
            />
          }
        />
      ) : null}
    </>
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
});
