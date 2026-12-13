"use client";

import { Trash2 } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_LOOK_WORDS,
  CHAPTER_PROFILE_WORDS,
  DELETE_CHANNEL_LABEL,
  channelBackgroundPicker,
  channelDisplayPicker,
  chatBackgroundErrorCopy,
  channelAccessPills,
  channelCategoryPicker,
  channelDefaultLevelPicker,
  memberLabel,
  useCategories,
  useChannelAccessNames,
  useChannelAlbumRow,
  useChannelDetailsEdit,
  useChannelMembers,
  useChapterChatBackground,
  useChatBackground,
  useMemberDisplayNames,
  useNotificationLevel,
  useSetChannelBackground,
  useSetChannelDisplayLock,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "@repo/hooks";
import { setChannelLocked } from "@repo/chat-core/density";
import {
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import {
  CHANNEL_SETTINGS_COPY,
  MORE_PANE_WORDS,
  SIDE_PANE_WORDS,
  acceptAttribute,
  channelAlbumLine,
  inspectUploadFile,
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
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { RolePills } from "./role-pills";

/** How many faces stand for the members before "and 41 more". */
const FACES_SHOWN = 6;

const SETTING_ROW_CLASS =
  "fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2 fr:first:border-t-0";
const FACT_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-start fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2.5 fr:first:border-t-0";
const SECTION_CLASS =
  "fr:m-0 fr:flex fr:items-baseline fr:gap-1.5 fr:px-1 fr:text-label fr:font-semibold fr:text-text-muted";

/**
 * A channel's details (R15Messages), from the three dots in its header or a
 * right click on it in the sidebar: what it is for, then yours (how it
 * notifies you, and whether it is pinned to the top of your list), then the
 * channel's (who can see it and post in it, its category), then who is in
 * it.
 *
 * Whoever may manage channels changes the channel right here (#7833; Paul,
 * 12-13, Discord-style): its name and what it's for, who can see and post as
 * role pills with an X and a +, its category, its default notifications,
 * whether it's the chapter's default channel, whether it counts in Activity,
 * its photo album, and Delete, red and last. Each change saves at once and
 * offers Undo (Paul's pick, 12-13); typed text saves on Enter or on leaving
 * the field, and Escape puts it back.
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
  onSeePinned,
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
  /** Opens the pinned messages in this pane's place. */
  onSeePinned: () => void;
  /** Opens the member's Saved, Threads or this channel's Links in its place (#7590). */
  onSeeList?: (list: "saved" | "threads" | "links") => void;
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
  const album = useChannelAlbumRow(channelId, see);
  const [deleting, setDeleting] = useState(false);

  const members = useChannelMembers(channelId);
  const people = members.data ?? [];

  const access = (question: ChannelAccessQuestion) => {
    const list = question === "see" ? see : post;
    const field = question === "see" ? "who_can_see" : "who_can_post";
    return (
      <RolePills
        question={question}
        everyone={list === null}
        pills={channelAccessPills(list, names.options)}
        options={names.options}
        disabled={edit.busy}
        onChange={
          editing && lists ? (next) => void edit.change(field, next) : undefined
        }
      />
    );
  };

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
          {editing ? (
            <div className="fr:flex fr:flex-col fr:gap-2 fr:px-1">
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
                value={edit.shown("description") ?? ""}
                maxLength={500}
                placeholder={CHANNEL_EDIT_WORDS.descriptionPlaceholder}
                onSave={async (next) =>
                  (await edit.change("description", next, { quiet: true }))
                    ? true
                    : CHANNEL_EDIT_WORDS.failed
                }
              />
            </div>
          ) : channel.description ? (
            <p className="fr:m-0 fr:px-1 fr:text-label fr:break-words fr:text-text">
              <EmojiText text={channel.description} />
            </p>
          ) : null}

          <Group>
            <div role="listitem" className={SETTING_ROW_CLASS}>
              <span className="fr:flex fr:min-w-0 fr:flex-col">
                <span className="fr:text-label fr:font-medium">
                  {SIDE_PANE_WORDS.notifications}
                </span>
                {notify.mutedLabel ? (
                  <span className="fr:text-meta fr:text-text-muted">
                    {notify.mutedLabel}
                    {" · "}
                    <LinkButton size="meta" onClick={notify.unmute}>
                      {CHANNEL_EDIT_WORDS.unmute}
                    </LinkButton>
                  </span>
                ) : null}
              </span>
              <Picker
                size="chip"
                align="end"
                label={SIDE_PANE_WORDS.notifications}
                disabled={!notify.known}
                value={notify.picked}
                placeholder={
                  notify.mutedLabel
                    ? CHANNEL_EDIT_WORDS.muted
                    : SIDE_PANE_WORDS.notifications
                }
                options={notify.levels}
                onChange={notify.pick}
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

          {onSeeList ? (
            <Group role="group" aria-label={MORE_PANE_WORDS.lists}>
              {(["saved", "threads", "links"] as const).map((list) => (
                <SettingRow key={list} title={MORE_PANE_WORDS[list]}>
                  <LinkButton size="meta" onClick={() => onSeeList(list)}>
                    {SIDE_PANE_WORDS.seeAll}
                  </LinkButton>
                </SettingRow>
              ))}
            </Group>
          ) : null}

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
                {editing ? (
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
            </dl>
          </Group>

          {editing ? (
            <ChannelSettingsGroup
              channel={channel}
              edit={edit}
              album={album}
              onSeePinned={onSeePinned}
            />
          ) : null}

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

          {editing ? (
            <div className="fr:px-1 fr:pt-2">
              <Button variant="danger" onClick={() => setDeleting(true)}>
                <Trash2 aria-hidden="true" />
                {DELETE_CHANNEL_LABEL}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <DeleteChannelDialog
        channel={deleting ? channel : null}
        onClose={() => setDeleting(false)}
        onDeleted={onClose}
      />
    </Pane>
  );
}

/**
 * The channel's settings an officer changes from Details: its default
 * notifications, the chapter's default channel, Activity, its photo album,
 * and its pins. Today's Chat settings page has each (#6031); here they save
 * the same way, with Undo.
 */
function ChannelSettingsGroup({
  channel,
  edit,
  album,
  onSeePinned,
}: {
  channel: ChatChannel;
  edit: ReturnType<typeof useChannelDetailsEdit>;
  album: ReturnType<typeof useChannelAlbumRow>;
  onSeePinned: () => void;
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
          meta={CHANNEL_SETTINGS_COPY.defaultsFootnote}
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
          meta={CHANNEL_SETTINGS_COPY.defaultChannelLine}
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
          meta={CHANNEL_SETTINGS_COPY.leaveOutOfActivityLine}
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
        {album.shown ? (
          <SettingRow
            title={CHANNEL_EDIT_WORDS.keepPhotoAlbum}
            meta={albumLine ?? undefined}
          >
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
          </SettingRow>
        ) : null}
        <SettingRow title={CHANNEL_EDIT_WORDS.pinnedMessages}>
          <LinkButton size="meta" onClick={onSeePinned}>
            {SIDE_PANE_WORDS.seeAll}
          </LinkButton>
        </SettingRow>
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
      <SettingRow title={CHANNEL_LOOK_WORDS.display} meta={display.meta}>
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
      meta={CHANNEL_LOOK_WORDS.alwaysFormalLine}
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
              onError: () =>
                toast({ line: CHANNEL_LOOK_WORDS.alwaysFormalFailed }),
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
 * and uploads it. A save that fails says why and the pick goes back.
 */
function BackgroundRow({ channelId }: { channelId: string }) {
  const read = useChatBackground(channelId);
  const chapterDefault = useChapterChatBackground();
  const set = useSetChannelBackground();
  const { isOffline } = useNetwork();
  const input = useRef<HTMLInputElement | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const picker = channelBackgroundPicker({
    channel: read.data,
    chapterDefault: chapterDefault.data,
    now: new Date(),
  });
  const save = (
    value: string,
    photo?: { body: Blob; filename: string; contentType: string },
  ) => {
    setPicking(value);
    set
      .mutateAsync({ channelId, background: picker.saved(value), photo })
      .catch((error: unknown) =>
        toast({ line: chatBackgroundErrorCopy(error) }),
      )
      .finally(() => setPicking(null));
  };
  return (
    <SettingRow
      title={CHANNEL_LOOK_WORDS.background}
      meta={CHANNEL_LOOK_WORDS.backgroundLine}
    >
      <Picker<string>
        size="chip"
        align="end"
        label={CHANNEL_LOOK_WORDS.background}
        disabled={isOffline || set.isPending || picker.value === null}
        value={picking ?? picker.value}
        placeholder={CHANNEL_LOOK_WORDS.background}
        options={picker.options}
        onChange={(next) => {
          if (next === "photo") input.current?.click();
          else save(next);
        }}
      />
      <input
        ref={input}
        type="file"
        hidden
        accept={acceptAttribute("image")}
        aria-label={CHAPTER_PROFILE_WORDS.photo}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const inspected = inspectUploadFile("image", file);
          if (!inspected.ok) {
            toast({
              line:
                inspected.reason === "size"
                  ? CHAPTER_PROFILE_WORDS.photoTooLarge
                  : CHAPTER_PROFILE_WORDS.photoWrongType,
            });
            return;
          }
          save("photo", {
            body: file,
            filename: file.name,
            contentType: inspected.contentType,
          });
        }}
      />
    </SettingRow>
  );
}

/** A setting: its name and one muted line, then its control. */
function SettingRow({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <div role="listitem" className={SETTING_ROW_CLASS}>
      <span className="fr:flex fr:min-w-0 fr:flex-col">
        <span className="fr:text-label fr:font-medium">{title}</span>
        {meta ? (
          <span className="fr:text-meta fr:text-text-muted">{meta}</span>
        ) : null}
      </span>
      {children}
    </div>
  );
}

/** One thing about the channel: what it is, then its answer. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={FACT_ROW_CLASS}>
      <dt className="fr:w-1/3 fr:shrink-0 fr:pt-1 fr:text-meta fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:break-words">
        {children}
      </dd>
    </div>
  );
}
