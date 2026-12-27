"use client";

import { onFirstTry } from "@repo/hooks/first-try";
import type { ReactNode } from "react";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_LOOK_WORDS,
  CHAPTER_CHAT_WORDS,
  CHAPTER_PROFILE_WORDS,
  channelDisplayPicker,
  memberLabel,
  settingsPageById,
  settingsPagePath,
  useChannelMembers,
  useMemberDisplayNames,
  useSetChannelBackground,
  CHANNEL_NAME_MAX,
  CHANNEL_DESCRIPTION_MAX,
} from "@repo/hooks";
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
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import {
  setChannelDensity,
  useChannelDensityOverride,
  useChannelDisplayLocked,
  useChatDensity,
} from "@/lib/chat/chat-density";
import { useNetwork } from "@/lib/providers/network-provider";
import { SavedField } from "../settings/saved-field";
import { AboutMark, StatusSymbol } from "@repo/ui/web/word-mark";
import { Button } from "@repo/ui/web/button";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { cn } from "../ui/cn";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Menu } from "../ui/menu";
import { Picker, PickerPill } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import {
  Skeleton,
  SkeletonControl,
  SkeletonFace,
  SkeletonWords,
} from "../ui/states";
import { Switch } from "@repo/ui/web/switch";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, dismissToast, toast } from "../ui/toast";
import { useBackgroundPick } from "./background-photo-pick";
import { RolePills } from "./role-pills";
import { Fact } from "./fact";
import { notificationEntries } from "./notification-entries";

/** How this pane says a change was made, or failed. */
const SAY: DetailsSay = {
  toasts: { toast, errorToast, dismissToast },
  from: "details-pane",
};

/** How many faces stand for the members before "and 41 more". */
const FACES_SHOWN = 6;

const SETTING_ROW_CLASS =
  "fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2 fr:first:border-t-0";
const SECTION_CLASS =
  "fr:m-0 fr:flex fr:items-baseline fr:gap-1.5 fr:text-label fr:font-semibold fr:text-text-muted";

/**
 * A channel's details (R15Messages), from the three dots in its header, a
 * right click on it in the sidebar, or Settings › Chat › Channels (#7899):
 * what it is for, then where to go from it (its Links, and its Reports for
 * whoever reviews them), then yours (how it notifies you, a mute for a
 * while, and whether it is pinned to the top of your list), then the
 * channel's (who can see it and post in it, its category, and whether
 * those still match the category), then who is in it.
 *
 * Whoever may manage channels changes the channel right here (#7833; Paul,
 * 12-13, Discord-style): its name and what it's for, who can see and post as
 * role pills with an X and a +, its category, putting it back on its
 * category's access, its default notifications, whether it's the chapter's
 * default channel, whether it counts in Activity, and its photo album. Each
 * change saves at once and offers Undo (Paul's pick, 12-13); typed text
 * saves on Enter or on leaving the field, and Escape puts it back. Delete
 * and Pinned messages are in the channel's ⋯ menu, not here (#7899 rows 6,
 * 19: a rare action is never a loud button, and a place to go is not a
 * setting).
 *
 * What a setting means is a small symbol beside it, its words on hover
 * (`AboutMark`), not a caption under it (#7899 row 18).
 *
 * What it reads, what may be changed and what a change says are
 * `useChannelDetails`, which the phone's details share (#7060).
 *
 * Everyone reads the pills, each in its role's colour (Paul's pick, 12-13,
 * replacing "role names are an officer's to read"). There's no "Made" row
 * (Paul, 12-13: not needed).
 */
export function DetailsPane({
  channel,
  canManage,
  canLockDisplay = false,
  canSetBackground = false,
  onSeeMembers,
  onSeeList,
  onClose,
  back,
}: {
  channel: ChatChannel;
  /** `channels:manage`: may change the channel here. */
  canManage: boolean;
  /** May set Always formal (`canSetChannelDisplayLock`). */
  canLockDisplay?: boolean;
  /** May set the channel's own background (`canSetChannelBackground`). */
  canSetBackground?: boolean;
  /** Opens Members in this pane's place. */
  onSeeMembers: () => void;
  /** Opens this channel's Links in its place (#7590). */
  onSeeList?: (list: "links") => void;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const channelId = channel.id;
  const title = `# ${channel.name}`;
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const details = useChannelDetails(channel, { canManage, ...SAY });
  const { editing, edit, notify, pin, reviews, reports, category } = details;
  const matching = details.categoryAccess;

  const members = useChannelMembers(channelId);
  const people = members.data ?? [];

  const access = ({
    label,
    privately,
    pills,
    letEveryonePost,
  }: typeof details.see) => (
    <Fact label={label}>
      {privately !== null ? (
        <span className="fr:text-label">{privately}</span>
      ) : letEveryonePost ? (
        <span className="fr:flex fr:flex-col fr:items-start fr:gap-1">
          <RolePills {...pills} />
          <LinkButton
            size="meta"
            disabled={edit.busy}
            onClick={letEveryonePost}
          >
            {CHANNEL_SETTINGS_COPY.letEveryonePost}
          </LinkButton>
        </span>
      ) : (
        <RolePills {...pills} />
      )}
    </Fact>
  );
  const links = onSeeList ? () => onSeeList("links") : null;

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  return (
    <Pane width={back ? "fill" : "side"} aria-label={SIDE_PANE_WORDS.details}>
      <PaneHeader
        compact
        title={title}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <div
        data-scroll-gutter
        className={cn(
          "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4",
          edgeClass,
        )}
      >
        <div className="fr:flex fr:flex-col fr:gap-3">
          {editing ? (
            <div className="fr:flex fr:flex-col fr:gap-2">
              <SavedField
                label={CHANNEL_SETTINGS_COPY.name}
                value={details.name}
                required
                maxLength={CHANNEL_NAME_MAX}
                onSave={details.saveName}
              />
              <SavedField
                label={CHANNEL_SETTINGS_COPY.description}
                value={details.description ?? ""}
                maxLength={CHANNEL_DESCRIPTION_MAX}
                placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
                onSave={details.saveDescription}
              />
            </div>
          ) : details.description ? (
            <p className="fr:m-0 fr:text-label fr:break-words fr:text-text">
              <EmojiText text={details.description} />
            </p>
          ) : null}

          {links || reviews ? (
            <Group>
              {links ? (
                <Row
                  size="compact"
                  lead={
                    <Symbol
                      name="link"
                      size="small"
                      className="fr:text-text-muted"
                    />
                  }
                  title={LINKS_PANE_WORDS.links}
                  trailing={<Opens />}
                  onOpen={links}
                />
              ) : null}
              {reviews ? (
                <Row
                  size="compact"
                  lead={
                    <Symbol
                      name="report"
                      size="small"
                      className="fr:text-text-muted"
                    />
                  }
                  title={CHANNEL_EDIT_WORDS.reports}
                  meta={
                    reports.count !== undefined ? (
                      CHAPTER_CHAT_WORDS.openReports(reports.count)
                    ) : reports.coming ? (
                      <SkeletonWords size="meta" width="short" />
                    ) : undefined
                  }
                  trailing={<Opens />}
                  href={channelReportsAddress(channelId)}
                />
              ) : null}
            </Group>
          ) : null}

          <Group>
            <div role="listitem" className={SETTING_ROW_CLASS}>
              <span className="fr:text-label fr:font-medium">
                {SIDE_PANE_WORDS.notifications}
              </span>
              {/* The sidebar row's own Notifications menu: one control. */}
              <Menu
                label={SIDE_PANE_WORDS.notifications}
                disabled={!notify.known}
                entries={notificationEntries(notify, notify)}
                trigger={
                  <PickerPill
                    size="chip"
                    label={SIDE_PANE_WORDS.notifications}
                    disabled={!notify.known}
                    shown={notify.shownLabel}
                    placeholder={SIDE_PANE_WORDS.notifications}
                  />
                }
              />
            </div>
            <div role="listitem" className={SETTING_ROW_CLASS}>
              <span className="fr:text-label fr:font-medium">
                {SIDE_PANE_WORDS.pinToTop}
              </span>
              <Switch
                label={SIDE_PANE_WORDS.pinToTop}
                checked={pin.pinned}
                disabled={!pin.known}
                onCheckedChange={pin.set}
              />
            </div>
            <DisplayRows channelId={channelId} canLock={canLockDisplay} />
            {canSetBackground ? <BackgroundRow channelId={channelId} /> : null}
          </Group>

          <h2 className={SECTION_CLASS}>{SIDE_PANE_WORDS.theChannel}</h2>
          <Group role="group" aria-label={SIDE_PANE_WORDS.theChannel}>
            <dl className="fr:m-0">
              {access(details.see)}
              {access(details.post)}
              <Fact label={SIDE_PANE_WORDS.category}>
                {category.coming ? (
                  <Skeleton label={CHANNEL_EDIT_WORDS.categoryLoading}>
                    {editing ? (
                      <SkeletonControl
                        size="chip"
                        className="fr:w-time-column"
                      />
                    ) : (
                      <SkeletonWords size="label" width="medium" />
                    )}
                  </Skeleton>
                ) : editing ? (
                  <Picker<string>
                    size="chip"
                    label={SIDE_PANE_WORDS.category}
                    disabled={edit.busy}
                    value={category.value}
                    options={category.options}
                    onChange={category.onChange}
                  />
                ) : (
                  <span className="fr:text-label">{category.name}</span>
                )}
              </Fact>
              {matching?.coming ? (
                <Fact label={CHANNEL_SETTINGS_COPY.access}>
                  <SkeletonWords size="label" width="medium" />
                </Fact>
              ) : matching ? (
                <Fact label={CHANNEL_SETTINGS_COPY.access}>
                  <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
                    <StatusSymbol {...matching.status} />
                    {matching.match ? (
                      <LinkButton
                        track="details-pane: match category label"
                        size="meta"
                        disabled={edit.busy}
                        onClick={matching.match.onMatch}
                      >
                        {matching.match.label}
                      </LinkButton>
                    ) : null}
                  </span>
                </Fact>
              ) : null}
            </dl>
          </Group>

          {editing ? (
            <ChannelSettingsGroup channel={channel} edit={edit} />
          ) : null}

          {onFirstTry(members) ? (
            <Skeleton
              label={SIDE_PANE_WORDS.membersLoading}
              className="fr:flex fr:flex-col fr:gap-3"
            >
              <SkeletonWords size="label" width="short" />
              <span aria-hidden="true">
                <FaceStack>
                  {Array.from({ length: FACES_SHOWN }, (_, at) => (
                    <SkeletonFace key={at} size="small" />
                  ))}
                </FaceStack>
              </span>
            </Skeleton>
          ) : members.data ? (
            <>
              <h2 className={SECTION_CLASS}>
                {SIDE_PANE_WORDS.members}
                <span className="fr:font-regular fr:text-text-faint">
                  {people.length}
                </span>
              </h2>
              <div className="fr:flex fr:items-center fr:gap-3">
                <span aria-hidden="true">
                  <FaceStack>
                    {people.slice(0, FACES_SHOWN).map((member) => (
                      <Face
                        key={member.user_id}
                        name={memberLabel(byId[member.user_id], member.user_id)}
                        src={avatarFor(member.user_id)}
                        tint={avatarTintFor(member.user_id)}
                        size="small"
                      />
                    ))}
                  </FaceStack>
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

/**
 * Where a channel's Reports row goes: Settings › Chapter › Chat's report
 * queue, showing only this channel's (`?item=`, #7899 row 14).
 */
function channelReportsAddress(channelId: string): string {
  const page = settingsPagePath(settingsPageById("chapter-chat"));
  return `${page}?view=reports&item=${encodeURIComponent(channelId)}`;
}

function Opens() {
  return <Symbol name="open" size="small" className="fr:text-text-faint" />;
}

/**
 * The channel's settings an officer changes from Details: its default
 * notifications, the chapter's default channel, Activity and its photo
 * album. Today's Chat settings page has each (#6031); here they save the
 * same way, with Undo.
 */
function ChannelSettingsGroup({
  channel,
  edit,
}: {
  channel: ChatChannel;
  edit: ReturnType<typeof useChannelDetails>["edit"];
}) {
  const { level, album } = useChannelDetailsSettings(channel, edit, SAY);
  return (
    <>
      <h2 className={SECTION_CLASS}>{CHANNEL_EDIT_WORDS.settings}</h2>
      <Group role="group" aria-label={CHANNEL_EDIT_WORDS.settings}>
        <SettingRow
          title={CHANNEL_EDIT_WORDS.defaultNotifications}
          about={CHANNEL_SETTINGS_COPY.defaultsFootnote}
        >
          <Picker<string>
            size="chip"
            align="end"
            label={CHANNEL_EDIT_WORDS.defaultNotifications}
            disabled={edit.busy}
            value={level.value}
            options={level.options}
            onChange={level.onChange}
          />
        </SettingRow>
        <SettingRow
          title={CHANNEL_EDIT_WORDS.defaultChannel}
          about={CHANNEL_SETTINGS_COPY.defaultChannelLine}
        >
          <Switch
            label={CHANNEL_EDIT_WORDS.defaultChannel}
            checked={edit.shown("is_default")}
            disabled={edit.busy}
            onCheckedChange={(next) => void edit.change("is_default", next)}
          />
        </SettingRow>
        <SettingRow
          title={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
          about={CHANNEL_SETTINGS_COPY.leaveOutOfActivityLine}
        >
          <Switch
            label={CHANNEL_EDIT_WORDS.leaveOutOfActivity}
            checked={edit.shown("activity_excluded")}
            disabled={edit.busy}
            onCheckedChange={(next) =>
              void edit.change("activity_excluded", next)
            }
          />
        </SettingRow>
        {album ? (
          <SettingRow
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            about={album.about ?? undefined}
          >
            {album.coming ? (
              <SkeletonControl size="chip" className="fr:w-control" />
            ) : (
              <Switch
                label={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
                checked={album.following}
                disabled={album.busy}
                onCheckedChange={album.set}
              />
            )}
          </SettingRow>
        ) : null}
      </Group>
    </>
  );
}

/**
 * Display (#3787): this channel's density on this browser, then Always
 * formal for whoever may set it. In an Always-formal channel the pick is
 * shown but can't be made, and says why.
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
    here: "web",
  });
  return (
    <>
      <SettingRow
        title={CHANNEL_LOOK_WORDS.display}
        about={display.meta}
        locked={display.disabled}
      >
        <Picker<string>
          size="chip"
          align="end"
          label={CHANNEL_LOOK_WORDS.display}
          disabled={display.disabled}
          value={display.value}
          placeholder={CHANNEL_LOOK_WORDS.alwaysFormal}
          options={display.options}
          onChange={(next) => setChannelDensity(channelId, display.saved(next))}
        />
      </SettingRow>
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
    <SettingRow
      title={CHANNEL_LOOK_WORDS.alwaysFormal}
      about={CHANNEL_LOOK_WORDS.alwaysFormalLine}
    >
      <Switch
        label={CHANNEL_LOOK_WORDS.alwaysFormal}
        checked={locked}
        disabled={formal.pending}
        onCheckedChange={formal.set}
      />
    </SettingRow>
  );
}

/**
 * Background (#4031): the channel's own, or the chapter default, for
 * whoever manages channels. A pick saves at once; Photo asks for one first
 * and uploads it, and once a photo is set Replace photo asks for another,
 * as the chapter default's page does (`useBackgroundPick`, the flow both
 * share). A save that fails says why and the pick goes back.
 */
function BackgroundRow({ channelId }: { channelId: string }) {
  const { picker, coming } = useChannelBackgroundChoice(channelId);
  const set = useSetChannelBackground();
  const { isOffline } = useNetwork();
  const { picking, pick, replacePhoto, fileInput } = useBackgroundPick<string>(
    (value, photo) =>
      set.mutateAsync({ channelId, background: picker.saved(value), photo }),
  );
  return (
    <>
      <SettingRow title={CHANNEL_LOOK_WORDS.background}>
        {coming ? (
          <SkeletonControl size="chip" className="fr:w-time-column" />
        ) : (
          <Picker<string>
            size="chip"
            align="end"
            label={CHANNEL_LOOK_WORDS.background}
            disabled={isOffline || set.isPending || picker.value === null}
            value={picking ?? picker.value}
            placeholder={CHANNEL_LOOK_WORDS.background}
            options={picker.options}
            onChange={pick}
          />
        )}
        {fileInput}
      </SettingRow>
      {/* The picker only answers a change, so picking Photo again over a
          photo does nothing: a new one comes from here. */}
      {picker.value === "photo" ? (
        <SettingRow title={CHAPTER_PROFILE_WORDS.photo}>
          <Button
            label={CHAPTER_PROFILE_WORDS.replacePhoto}
            size="small"
            pending={set.isPending}
            disabled={isOffline}
            onClick={replacePhoto}
          />
        </SettingRow>
      ) : null}
    </>
  );
}

/**
 * A setting: its name, what it means as a symbol whose words show on hover
 * (a lock when it can't be changed right now), then its control.
 */
function SettingRow({
  title,
  about,
  locked = false,
  children,
}: {
  title: string;
  about?: string;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <div role="listitem" className={SETTING_ROW_CLASS}>
      <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-1">
        <span className="fr:text-label fr:font-medium">{title}</span>
        {about ? (
          <AboutMark word={about} mark={locked ? "lock" : "about"} />
        ) : null}
      </span>
      {/* A long pick is cut short here, never drawn over the title. */}
      <span className="fr:flex fr:min-w-0 fr:justify-end">{children}</span>
    </div>
  );
}
