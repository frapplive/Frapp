import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_LOOK_WORDS,
  CHAPTER_CHAT_WORDS,
  CHAPTER_PROFILE_WORDS,
  channelDisplayPicker,
  useRequestChatBackgroundPhotoUrl,
  useSetChannelBackground,
  CHANNEL_NAME_MAX,
  CHANNEL_DESCRIPTION_MAX,
} from "@repo/hooks";
import { CHANNEL_ACCESS_EVERYONE } from "@repo/hooks/channel-access";
import {
  useAlwaysFormal,
  useChannelBackgroundChoice,
  useChannelDetails,
  useChannelDetailsSettings,
  type DetailsSay,
} from "@repo/hooks/use-channel-details";
import {
  CHANNEL_SETTINGS_COPY,
  LINKS_PANE_WORDS,
  OFFLINE_WORD,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { saveChatBackgroundPick } from "@/lib/chat/chat-background-photo";
import {
  setChannelDensity,
  useChannelDensityOverride,
  useChannelDisplayLocked,
  useChatDensity,
} from "@/lib/chat/chat-density";
import { useConnection } from "@/lib/connection/use-connection";
import { color, size, space, text } from "@repo/theme/phone";
import { ChannelFact } from "@repo/ui/phone/channel-fact";
import { AboutMark, StatusSymbol } from "@repo/ui/phone/word-mark";
import { Button } from "@repo/ui/phone/button";
import { emojiText } from "@repo/ui/phone/emoji";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonControl } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { dismissToast, errorToast, toast } from "@repo/ui/phone/toast";
import { SavedField } from "../settings/saved-field";
import { channelLinksPath, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { RolePills } from "./role-pills";
import type { ScreenChannel } from "./screen-channel";
import { NotificationSheet } from "./notification-sheet";

/** How these details say a change was made, or failed. */
const SAY: DetailsSay = {
  toasts: { toast, errorToast, dismissToast },
  from: "channel-details",
};

/**
 * A channel's details on the phone (#7038, the phone's half of web's
 * `apps/web/frapp/chat/details-pane.tsx`, R15Messages), on its own screen
 * (`channel-details-screen.tsx`): what it is for, then where to go from it (its
 * Reports, for whoever reviews them), then yours (how it notifies you, a
 * mute for a while, and whether it is pinned to the top of your list), then
 * the channel's (who can see it and post in it, its category, and whether
 * those still match the category). The words and their order are web's
 * (`SIDE_PANE_WORDS`), and both read them through `useChannelDetails`. Web's Links row has no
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
  const details = useChannelDetails(channel, { canManage, ...SAY });
  const { editing, edit, notify, pin, reviews, reports, category } = details;
  const matching = details.categoryAccess;
  // One control for it, the sheet a row's long press opens (#7833).
  const [notifying, setNotifying] = useState(false);

  const nav = useShellNav();

  const access = ({
    label,
    privately,
    pills,
    letEveryonePost,
  }: typeof details.see) =>
    privately !== null ? (
      <ChannelFact label={label} value={privately} />
    ) : (
      <ChannelFact
        label={label}
        // Read only, the row is read out as one: what it is, then the roles.
        spoken={
          pills.onChange
            ? undefined
            : pills.everyone
              ? CHANNEL_ACCESS_EVERYONE[pills.question]
              : pills.pills.map((pill) => pill.name).join(", ")
        }
      >
        <RolePills {...pills} />
        {letEveryonePost ? (
          <LinkButton
            size="meta"
            label={CHANNEL_SETTINGS_COPY.letEveryonePost}
            disabled={edit.busy}
            onPress={letEveryonePost}
          />
        ) : null}
      </ChannelFact>
    );

  const { description } = details;
  return (
    <View style={styles.details}>
      {editing ? (
        <View style={styles.fields}>
          <SavedField
            label={CHANNEL_SETTINGS_COPY.name}
            value={details.name}
            required
            maxLength={CHANNEL_NAME_MAX}
            onSave={details.saveName}
          />
          <SavedField
            label={CHANNEL_SETTINGS_COPY.description}
            value={description ?? ""}
            maxLength={CHANNEL_DESCRIPTION_MAX}
            placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
            onSave={details.saveDescription}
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
          trailing={<RowArrow />}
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
              reports.count !== undefined
                ? CHAPTER_CHAT_WORDS.openReports(reports.count)
                : undefined
            }
            metaComing={reports.coming}
            trailing={<RowArrow />}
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
              checked={pin.pinned}
              disabled={!pin.known}
              onCheckedChange={pin.set}
            />
          }
        />
        <DisplayRows channelId={channelId} canLock={canLockDisplay} />
        {canSetBackground ? <BackgroundRow channelId={channelId} /> : null}
      </Group>

      <View>
        <SectionHeader title={CHANNEL_SETTINGS_COPY.permissions} />
        <Group>
          {access(details.see)}
          {access(details.post)}
          {category.coming ? (
            <ChannelFact
              label={SIDE_PANE_WORDS.category}
              spoken={CHANNEL_EDIT_WORDS.categoryLoading}
              answer="control"
            >
              <Skeleton label={CHANNEL_EDIT_WORDS.categoryLoading}>
                <SkeletonControl size="chip" width="pill" />
              </Skeleton>
            </ChannelFact>
          ) : editing ? (
            <ChannelFact label={SIDE_PANE_WORDS.category} answer="control">
              <Picker<string>
                size="small"
                label={SIDE_PANE_WORDS.category}
                disabled={edit.busy}
                value={category.value}
                options={category.options}
                onChange={category.onChange}
              />
            </ChannelFact>
          ) : (
            <ChannelFact
              label={SIDE_PANE_WORDS.category}
              value={category.name}
            />
          )}
          {matching?.coming ? (
            <ChannelFact
              label={CHANNEL_SETTINGS_COPY.matchesCategory}
              answer="control"
            >
              <SkeletonControl size="chip" width="pill" />
            </ChannelFact>
          ) : matching ? (
            <ChannelFact
              label={CHANNEL_SETTINGS_COPY.matchesCategory}
              answer="control"
            >
              <View style={styles.trailing}>
                <StatusSymbol {...matching.status} />
                {matching.match ? (
                  <LinkButton
                    track="channel-details: match category label"
                    size="meta"
                    label={matching.match.label}
                    disabled={edit.busy}
                    onPress={matching.match.onMatch}
                  />
                ) : null}
              </View>
            </ChannelFact>
          ) : null}
        </Group>
      </View>

      {editing ? <ChannelSettingsGroup channel={channel} edit={edit} /> : null}
    </View>
  );
}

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
}: {
  channel: ScreenChannel;
  edit: ReturnType<typeof useChannelDetails>["edit"];
}) {
  const { level, album } = useChannelDetailsSettings(channel, edit, SAY);
  return (
    <View>
      <SectionHeader title={CHANNEL_EDIT_WORDS.settings} />
      <Group>
        <Row
          size="base"
          title={CHANNEL_EDIT_WORDS.defaultNotifications}
          trailing={<AboutMark word={CHANNEL_SETTINGS_COPY.defaultsFootnote} />}
          // Under the name: a level's whole words leave no room beside it.
          under={
            <Picker<string>
              size="small"
              label={CHANNEL_EDIT_WORDS.defaultNotifications}
              disabled={edit.busy}
              value={level.value}
              options={level.options}
              onChange={level.onChange}
            />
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
        {album ? (
          <Row
            size="base"
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            trailing={
              album.coming ? (
                <SkeletonControl size="chip" width="pill" />
              ) : (
                <WithAbout about={album.about}>
                  <Switch
                    label={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
                    checked={album.following}
                    disabled={album.busy}
                    onCheckedChange={album.set}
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
  const formal = useAlwaysFormal(channelId, SAY);
  return (
    <Row
      size="base"
      title={CHANNEL_LOOK_WORDS.alwaysFormal}
      trailing={
        <WithAbout about={CHANNEL_LOOK_WORDS.alwaysFormalLine}>
          <Switch
            label={CHANNEL_LOOK_WORDS.alwaysFormal}
            checked={locked}
            disabled={formal.pending}
            onCheckedChange={formal.set}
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
  const { picker, coming } = useChannelBackgroundChoice(channelId);
  const set = useSetChannelBackground();
  const requestPhotoUrl = useRequestChatBackgroundPhotoUrl();
  const { isOffline } = useConnection();
  const [picking, setPicking] = useState<string | null>(null);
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
          coming ? (
            <SkeletonControl size="small" width="picker" />
          ) : (
            <Picker<string>
              size="small"
              label={CHANNEL_LOOK_WORDS.background}
              placeholder={CHANNEL_LOOK_WORDS.background}
              disabled={isOffline || picking !== null || picker.value === null}
              value={picking ?? picker.value}
              options={picker.options}
              onChange={(next) => void pick(next)}
            />
          )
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
  fields: { gap: space[3] },
  description: {
    ...text("label"),
    color: color.text,
    paddingHorizontal: size.screenInset,
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
