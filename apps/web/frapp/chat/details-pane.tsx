"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { onFirstTry } from "@repo/hooks/first-try";
import { useMemo, type ReactNode } from "react";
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
  memberLabel,
  settingsPageById,
  settingsPagePath,
  useCategories,
  useChannelAccessNames,
  useChannelAlbumRow,
  useChannelDetailsEdit,
  useChannelMembers,
  useChapterChatBackground,
  useChatReports,
  useChatBackground,
  useMemberDisplayNames,
  useNotificationLevel,
  usePermissionList,
  useSetChannelBackground,
  useSetChannelDisplayLock,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
  CHANNEL_NAME_MAX,
  CHANNEL_DESCRIPTION_MAX,
} from "@repo/hooks";
import { setChannelLocked } from "@repo/chat-core/density";
import {
  channelAccessSummaryLine,
  matchesCategoryAccess,
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { chatToolAccess } from "@repo/hooks/chapter-chat-model";
import {
  CHANNEL_SETTINGS_COPY,
  LINKS_PANE_WORDS,
  SIDE_PANE_WORDS,
  categoryAccessStatus,
  channelAlbumLine,
  matchCategoryLabel,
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
import { AboutMark } from "../ui/about-mark";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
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
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { errorToast, tellNoticeAs } from "../ui/toast";
import { useBackgroundPick } from "./background-photo-pick";
import { RolePills } from "./role-pills";
import { Fact } from "./fact";
import { notificationEntries } from "./notification-entries";

const TELL_SAVED = tellNoticeAs("details-pane: edit");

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
  // The audit log is Frapp's own: read here, never changed (#3909).
  const editing = canManage && channel.is_audit_log !== true;

  // How it notifies you.
  const notify = useNotificationLevel(channelId, (error) =>
    errorToast({
      line: failureLine(error, SIDE_PANE_WORDS.notificationsFailed),
      track: "details-pane: notifications failed",
    }),
  );

  // Whether it is pinned to the top of your list.
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: (error) =>
      errorToast({
        line: failureLine(error, SIDE_PANE_WORDS.pinToTopFailed),
        track: "details-pane: pin to top failed",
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
  const category = categoryRows.find((entry) => entry.id === categoryId);
  const album = useChannelAlbumRow(channelId, see);
  const matches =
    lists && category
      ? matchesCategoryAccess(see, post, category as CategoryAccess)
      : null;
  // The chat reports the API shows whoever reviews them
  // (`chat-report.controller.ts`: members:view and channels:manage).
  const { reviews } = chatToolAccess(usePermissionList());
  const reports = useChatReports("open", channelId, reviews);

  const members = useChannelMembers(channelId);
  const people = members.data ?? [];

  const access = (question: ChannelAccessQuestion) => {
    const list = question === "see" ? see : post;
    const field = question === "see" ? "who_can_see" : "who_can_post";
    const pills = (
      <RolePills
        question={question}
        everyone={list === null}
        pills={channelAccessPills(list, names.options, byId)}
        options={names.options}
        coming={names.coming}
        disabled={edit.busy}
        summary={
          editing && lists
            ? channelAccessSummaryLine(
                question,
                list,
                names.options,
                names.known,
              )
            : undefined
        }
        onChange={
          editing && lists ? (next) => void edit.change(field, next) : undefined
        }
      />
    );
    // A private channel made read-only before #3722 kept the roles that
    // could post there; the pills' Open to everyone is only for channels
    // that take lists, so it opens to everyone in it from here (today's
    // "Let everyone in it post"). It can't be narrowed.
    if (question === "post" && editing && !lists && list !== null) {
      return (
        <span className="fr:flex fr:flex-col fr:items-start fr:gap-1">
          {pills}
          <LinkButton
            size="meta"
            disabled={edit.busy}
            onClick={() =>
              void edit.change("who_can_post", null, { undo: false })
            }
          >
            {CHANNEL_SETTINGS_COPY.letEveryonePost}
          </LinkButton>
        </span>
      );
    }
    return pills;
  };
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
                value={edit.shown("description") ?? ""}
                maxLength={CHANNEL_DESCRIPTION_MAX}
                placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
                onSave={async (next) =>
                  (await edit.change("description", next, { quiet: true }))
                    ? true
                    : CHANNEL_EDIT_WORDS.failed
                }
              />
            </div>
          ) : channel.description ? (
            <p className="fr:m-0 fr:text-label fr:break-words fr:text-text">
              <EmojiText text={channel.description} />
            </p>
          ) : null}

          {links || reviews ? (
            <Group>
              {links ? (
                <Row
                  size="compact"
                  lead={
                    <S.link aria-hidden="true" className={NAV_ICON_CLASS} />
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
                    <S.report aria-hidden="true" className={NAV_ICON_CLASS} />
                  }
                  title={CHANNEL_EDIT_WORDS.reports}
                  meta={
                    reports.data !== undefined ? (
                      CHAPTER_CHAT_WORDS.openReports(reports.data.length)
                    ) : onFirstTry(reports) ? (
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
                checked={pinnedIds.has(channelId)}
                disabled={!pinsKnown}
                onCheckedChange={(pinned) => setPinned({ channelId, pinned })}
              />
            </div>
            <DisplayRows channelId={channelId} canLock={canLockDisplay} />
            {canSetBackground ? <BackgroundRow channelId={channelId} /> : null}
          </Group>

          <h2 className={SECTION_CLASS}>{SIDE_PANE_WORDS.theChannel}</h2>
          <Group role="group" aria-label={SIDE_PANE_WORDS.theChannel}>
            <dl className="fr:m-0">
              <Fact label={SIDE_PANE_WORDS.whoCanSee}>
                {lists || see !== null ? (
                  access("see")
                ) : (
                  <span className="fr:text-label">
                    {CHANNEL_SETTINGS_COPY.privateSee}
                  </span>
                )}
              </Fact>
              <Fact label={SIDE_PANE_WORDS.whoCanPost}>
                {lists || post !== null ? (
                  access("post")
                ) : (
                  <span className="fr:text-label">
                    {CHANNEL_SETTINGS_COPY.privatePost}
                  </span>
                )}
              </Fact>
              <Fact label={SIDE_PANE_WORDS.category}>
                {categoryComing ? (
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
                    value={categoryPicker.value}
                    options={categoryPicker.options}
                    onChange={(next) =>
                      void edit.change(
                        "category_id",
                        categoryPicker.saved(next),
                      )
                    }
                  />
                ) : (
                  <span className="fr:text-label">
                    {category?.name ?? SIDE_PANE_WORDS.noCategory}
                  </span>
                )}
              </Fact>
              {categoryComing && lists ? (
                <Fact label={CHANNEL_SETTINGS_COPY.access}>
                  <SkeletonWords size="label" width="medium" />
                </Fact>
              ) : category && matches !== null ? (
                <Fact label={CHANNEL_SETTINGS_COPY.access}>
                  <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
                    <StatusSymbol
                      {...categoryAccessStatus(category.name, matches)}
                    />
                    {editing && !matches ? (
                      <LinkButton
                        track="details-pane: match category label"
                        size="meta"
                        disabled={edit.busy}
                        onClick={() =>
                          void edit.matchCategory(category as CategoryAccess)
                        }
                      >
                        {matchCategoryLabel(category.name)}
                      </LinkButton>
                    ) : null}
                  </span>
                </Fact>
              ) : null}
            </dl>
          </Group>

          {editing ? (
            <ChannelSettingsGroup channel={channel} edit={edit} album={album} />
          ) : null}

          {onFirstTry(members) ? (
            <Skeleton
              label={SIDE_PANE_WORDS.membersLoading}
              className="fr:flex fr:flex-col fr:gap-3"
            >
              <SkeletonWords size="label" width="short" />
              <span className="fr:flex fr:-space-x-1.5" aria-hidden="true">
                {Array.from({ length: FACES_SHOWN }, (_, at) => (
                  <SkeletonFace key={at} size="small" />
                ))}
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

/** A category as Match reads it: its who can see and post. */
type CategoryAccess = {
  who_can_see?: readonly string[] | null;
  who_can_post?: readonly string[] | null;
};

/**
 * Where a channel's Reports row goes: Settings › Chapter › Chat's report
 * queue, showing only this channel's (`?item=`, #7899 row 14).
 */
function channelReportsAddress(channelId: string): string {
  const page = settingsPagePath(settingsPageById("chapter-chat"));
  return `${page}?view=reports&item=${encodeURIComponent(channelId)}`;
}

const NAV_ICON_CLASS = "fr:size-icon-small fr:text-text-muted";

function Opens() {
  return (
    <S.open
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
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
  album,
}: {
  channel: ChatChannel;
  edit: ReturnType<typeof useChannelDetailsEdit>;
  album: ReturnType<typeof useChannelAlbumRow>;
}) {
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
            value={levelPicker.value}
            options={levelPicker.options}
            onChange={(next) =>
              void edit.change(
                "default_notification_level",
                levelPicker.saved(next),
              )
            }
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
        {album.shown || album.coming ? (
          <SettingRow
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            about={albumLine ?? undefined}
          >
            {album.coming ? (
              <SkeletonControl size="chip" className="fr:w-control" />
            ) : (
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
                        track: "details-pane: photo album failed",
                      });
                  })
                }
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
  const setLock = useSetChannelDisplayLock();
  return (
    <SettingRow
      title={CHANNEL_LOOK_WORDS.alwaysFormal}
      about={CHANNEL_LOOK_WORDS.alwaysFormalLine}
    >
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
                  track: "details-pane: always formal failed",
                }),
            },
          )
        }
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
  const read = useChatBackground(channelId);
  const chapterDefault = useChapterChatBackground();
  const set = useSetChannelBackground();
  const { isOffline } = useNetwork();
  const picker = channelBackgroundPicker({
    channel: read.data,
    chapterDefault: chapterDefault.data,
    now: new Date(),
  });
  const { picking, pick, replacePhoto, fileInput } = useBackgroundPick<string>(
    (value, photo) =>
      set.mutateAsync({ channelId, background: picker.saved(value), photo }),
  );
  return (
    <>
      <SettingRow
        title={CHANNEL_LOOK_WORDS.background}
        about={CHANNEL_LOOK_WORDS.backgroundLine}
      >
        {onFirstTry(read) || onFirstTry(chapterDefault) ? (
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
            size="small"
            pending={set.isPending}
            disabled={isOffline}
            onClick={replacePhoto}
          >
            {CHAPTER_PROFILE_WORDS.replacePhoto}
          </Button>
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
