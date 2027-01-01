"use client";

import { useMemo } from "react";
import { setChannelLocked } from "@repo/chat-core/density";
import {
  CHANNEL_SETTINGS_COPY,
  categoryAccessStatus,
  channelAlbumLine,
  matchCategoryLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import {
  channelAccessSummaryLine,
  matchesCategoryAccess,
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "./channel-access";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessPills,
  channelCategoryPicker,
  channelDefaultLevelPicker,
  useChannelAccessNames,
  useChannelDetailsEdit,
  type EditableChannel,
} from "./channel-details-edit";
import { CHANNEL_LOOK_WORDS, channelBackgroundPicker } from "./channel-look";
import { useNotificationLevel } from "./channel-notification-level";
import { chatToolAccess } from "./chapter-chat-model";
import { failureLine } from "./error-copy";
import { onFirstTry } from "./first-try";
import { useCategories, useSetChannelDisplayLock } from "./use-chat";
import {
  useChapterChatBackground,
  useChatBackground,
} from "./use-chat-background";
import { useChatReports } from "./use-chat-reports";
import {
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "./use-chat-sidebar";
import { tellWith, type SaysToasts } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import { useChannelAlbumRow } from "./use-photo-albums";
import { usePermissionList } from "./use-user";

/*
 * A channel's details, web's side pane and the phone's screen (R15Messages,
 * #7060): what each reads, what each may change, and what each says when a
 * change fails. Each app draws the rows its own way.
 *
 * `from` is the screen's own name in PostHog ("details-pane",
 * "channel-details"), which leads every toast's `track`.
 */

/** The channel row, as far as its details read it. */
export type DetailedChannel = EditableChannel & {
  type: string;
  is_read_only?: boolean | null;
  /** The chapter's audit log, `#chapter-audit` (#3909). */
  is_audit_log?: boolean;
};

/** How a screen says that a change failed, and the name it says it under. */
export type DetailsSay = { toasts: SaysToasts; from: string };

/** A category as details read it: its name and who can see and post. */
type CategoryRow = {
  id: string;
  name: string;
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
};

/**
 * What a channel is, how it treats you, and who it is for. Whoever may
 * manage channels changes it right there (#7833; Paul, 12-13,
 * Discord-style): each change saves at once and offers Undo
 * (`useChannelDetailsEdit`).
 */
export function useChannelDetails(
  channel: DetailedChannel,
  {
    canManage,
    toasts,
    from,
  }: DetailsSay & {
    /** `channels:manage`: may change the channel here. */
    canManage: boolean;
  },
) {
  const channelId = channel.id;
  const { byId } = useMemberDisplayNames();
  // The audit log is Frapp's own: read here, never changed (#3909).
  const editing = canManage && channel.is_audit_log !== true;

  // How it notifies you.
  const notify = useNotificationLevel(channelId, (error) =>
    toasts.errorToast({
      line: failureLine(error, SIDE_PANE_WORDS.notificationsFailed),
      track: `${from}: notifications failed`,
    }),
  );

  // Whether it is pinned to the top of your list.
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: (error) =>
      toasts.errorToast({
        line: failureLine(error, SIDE_PANE_WORDS.pinToTopFailed),
        track: `${from}: pin to top failed`,
      }),
  }).mutate;

  // The channel's own, changed in place by whoever may.
  const edit = useChannelDetailsEdit(
    channel,
    tellWith(toasts).tellNoticeAs(`${from}: edit`),
  );
  const see = edit.shown("who_can_see");
  const post = edit.shown("who_can_post");
  const lists = takesChannelAccessLists(channel);
  const names = useChannelAccessNames(
    channelId,
    canManage,
    see !== null || post !== null || editing,
  );
  const changesLists = editing && lists;

  const categories = useCategories();
  const categoryRows = useMemo(
    () =>
      Array.isArray(categories.data) ? (categories.data as CategoryRow[]) : [],
    [categories.data],
  );
  const categoryId = edit.shown("category_id");
  const picker = channelCategoryPicker(categoryRows, categoryId);
  // The channel's category isn't read yet, so its two rows stand as bars.
  const categoryComing = categoryId !== null && onFirstTry(categories);
  const category = categoryRows.find((entry) => entry.id === categoryId);
  const matches =
    lists && category ? matchesCategoryAccess(see, post, category) : null;

  // The chat reports the API shows whoever reviews them
  // (`chat-report.controller.ts`: members:view and channels:manage).
  const { reviews } = chatToolAccess(usePermissionList());
  const reports = useChatReports("open", channelId, reviews);

  /** A typed field says its own failure under itself, so its save is quiet. */
  const saveTyped =
    (field: "name" | "description") =>
    async (next: string, stored: string): Promise<true | string> =>
      (await edit.change(field, next, { quiet: true, stored }))
        ? true
        : CHANNEL_EDIT_WORDS.failed;

  /** Who can see it, or who can post in it. */
  const access = (question: ChannelAccessQuestion) => {
    const list = question === "see" ? see : post;
    const field = question === "see" ? "who_can_see" : "who_can_post";
    return {
      label:
        question === "see"
          ? CHANNEL_SETTINGS_COPY.canSee
          : CHANNEL_SETTINGS_COPY.canPost,
      /** A private channel keeps no list: the words for its members alone. */
      privately:
        !lists && list === null
          ? question === "see"
            ? CHANNEL_SETTINGS_COPY.privateSee
            : CHANNEL_SETTINGS_COPY.privatePost
          : null,
      /** Each app's `RolePills`: everyone reads them, each in its colour. */
      pills: {
        question,
        everyone: list === null,
        pills: channelAccessPills(list, names.options, byId),
        options: names.options,
        coming: names.coming,
        disabled: edit.busy,
        summary: changesLists
          ? channelAccessSummaryLine(question, list, names.options, names.known)
          : undefined,
        onChange: changesLists
          ? (next: string[] | null) => void edit.change(field, next)
          : undefined,
      },
      /**
       * A private channel made read-only before #3722 kept the roles that
       * could post there; the pills' Open to everyone is only for channels
       * that take lists, so it opens to everyone in it from here ("Let
       * everyone in it post"). It can't be narrowed, nor undone.
       */
      letEveryonePost:
        question === "post" && editing && !lists && list !== null
          ? () => void edit.change("who_can_post", null, { undo: false })
          : null,
    };
  };

  return {
    editing,
    edit,
    name: edit.shown("name"),
    description: edit.shown("description"),
    saveName: saveTyped("name"),
    saveDescription: saveTyped("description"),
    notify,
    pin: {
      pinned: pinnedIds.has(channelId),
      known: pinsKnown,
      set: (pinned: boolean) => setPinned({ channelId, pinned }),
    },
    /** Whether the viewer reviews reports, and this channel's open ones. */
    reviews,
    reports: {
      count: reports.data?.length,
      coming: onFirstTry(reports),
    },
    see: access("see"),
    post: access("post"),
    category: {
      coming: categoryComing,
      name: category?.name ?? SIDE_PANE_WORDS.noCategory,
      value: picker.value,
      options: picker.options,
      onChange: (next: string) =>
        void edit.change("category_id", picker.saved(next)),
    },
    /**
     * Whether its lists still match its category's, and putting them back
     * (`match`, for whoever may, while they don't). `null` where there is
     * nothing to match; `coming` while the category is read.
     */
    categoryAccess:
      categoryComing && lists
        ? ({ coming: true } as const)
        : category && matches !== null
          ? ({
              coming: false,
              status: categoryAccessStatus(category.name, matches),
              match:
                editing && !matches
                  ? {
                      label: matchCategoryLabel(category.name),
                      onMatch: () => void edit.matchCategory(category),
                    }
                  : null,
            } as const)
          : null,
  };
}

/**
 * The settings an officer changes from a channel's details: its default
 * notifications, and whether it keeps a photo album. Its default channel and
 * Activity switches are plain fields of `edit`. Each saves at once.
 */
export function useChannelDetailsSettings(
  channel: DetailedChannel,
  edit: ReturnType<typeof useChannelDetailsEdit>,
  { toasts, from }: DetailsSay,
) {
  const album = useChannelAlbumRow(channel.id, edit.shown("who_can_see"));
  const level = channelDefaultLevelPicker(
    channel,
    edit.shown("default_notification_level"),
  );
  return {
    level: {
      value: level.value,
      options: level.options,
      onChange: (next: string) =>
        void edit.change("default_notification_level", level.saved(next)),
    },
    /** `null` where the channel can't keep one. */
    album:
      album.shown || album.coming
        ? {
            coming: album.coming,
            about: channelAlbumLine({
              following: album.following,
              open: album.open,
              albumTitle: album.album?.title ?? null,
            }),
            following: album.following,
            busy: album.busy,
            set: (next: boolean) =>
              void album.set(next).then((error) => {
                if (error)
                  toasts.errorToast({
                    line: failureLine(
                      error,
                      CHANNEL_SETTINGS_COPY.photoAlbumFailed,
                    ),
                    track: `${from}: photo album failed`,
                  });
              }),
          }
        : null,
  };
}

/** Always formal (#3787), for the channel's creator or an officer. */
export function useAlwaysFormal(
  channelId: string,
  { toasts, from }: DetailsSay,
) {
  const setLock = useSetChannelDisplayLock();
  return {
    pending: setLock.isPending,
    set: (locked: boolean) =>
      setLock.mutate(
        { id: channelId, locked },
        {
          onSuccess: () => setChannelLocked(channelId, locked),
          onError: (error) =>
            toasts.errorToast({
              line: failureLine(error, CHANNEL_LOOK_WORDS.alwaysFormalFailed),
              track: `${from}: always formal failed`,
            }),
        },
      ),
  };
}

/**
 * The channel's own background, or the chapter default (#4031), as its
 * picker shows it. Saving a pick is each app's own: a photo is picked and
 * uploaded differently on each.
 */
export function useChannelBackgroundChoice(channelId: string) {
  const read = useChatBackground(channelId);
  const chapterDefault = useChapterChatBackground();
  return {
    /** Either answer is out for the first time. */
    coming: onFirstTry(read) || onFirstTry(chapterDefault),
    picker: channelBackgroundPicker({
      channel: read.data,
      chapterDefault: chapterDefault.data,
      now: new Date(),
    }),
  };
}
