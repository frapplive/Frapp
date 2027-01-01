import { useMemo } from "react";
import { SIDE_PANE_WORDS, sameChannelAccessList } from "@repo/validation";
import {
  selectChannelAccessOptions,
  type ChannelAccessQuestion,
} from "./channel-access";
import { CHANNEL_EDIT_WORDS, channelAccessPills } from "./channel-details-edit";
import { CATEGORY_MENU_WORDS } from "./channel-row-menu";
import { asRows, type ChapterCategoryRow } from "./chapter-channels";
import { useHeldRowSaves } from "./held-row-saves";
import { ACCESS_WORDS } from "./resource-access";
import {
  useCategories,
  useCategoryFollowers,
  useChannelAccessOptions,
  useUpdateCategory,
} from "./use-chat";
import type { Notice } from "./use-failure-line";

/**
 * A category's who can see and who can post (#7899 row 11), from its
 * heading's menu in Chat, for whoever may manage channels
 * (`PATCH /v1/channels/categories/{id}` asks `channels:manage`). Web's
 * `CategoryAccessDialog` and the phone's `CategoryAccessSheet` read it, so
 * the two say the same words and save the same way.
 *
 * It replaces today's Chat admin "Who can see and post" editor
 * (`chat-admin-page.tsx`), with Details' pills (`RolePills`) in place of its
 * fields, and Details' way of saving: each change saves at once and offers
 * Undo (Paul's pick for Details, 12-13). The server moves every channel in
 * the category that matched it in the same write, so the sheet names those
 * channels as a fact row, as today's editor did before Save. It reads them
 * from `GET /v1/channels/categories/{id}/followers` (#7906), which counts
 * the ones the officer can't read too: `GET /v1/channels` leaves those out,
 * and they move all the same.
 */

export const CATEGORY_ACCESS_WORDS = {
  /** The menu row that opens it, and its title. */
  title: CATEGORY_MENU_WORDS.access,
  /** The dialog's and the sheet's head: "Permissions for Rush". */
  titleFor: (name: string) => `${CATEGORY_MENU_WORDS.access} for ${name}`,
  whoCanSee: SIDE_PANE_WORDS.whoCanSee,
  whoCanPost: SIDE_PANE_WORDS.whoCanPost,
  /** The fact row naming the channels a change also moves. */
  following: "Channels that follow it",
  noneFollowing: "None",
  followingFailed: "Couldn't load the channels that follow it.",
  done: "Done",
  loadFailed: ACCESS_WORDS.cantLoad,
} as const;

/** Each list's name in its toast line ("Who can see changed"). */
const FIELD_WORDS = {
  who_can_see: SIDE_PANE_WORDS.whoCanSee,
  who_can_post: SIDE_PANE_WORDS.whoCanPost,
} as const;

/** What `GET /v1/channels/categories/{id}/followers` answers. */
export type CategoryFollowers = {
  channels: readonly { id: string; name: string }[];
  hidden_count: number;
};

/**
 * "#rush, #formal", "#rush, #formal, and 1 you can't see",
 * "2 channels you can't see", or the none word. Names keep the server's
 * order, which is the channel list's, so the line reads as the rail does.
 */
export function categoryFollowersLine(followers: CategoryFollowers): string {
  const names = followers.channels.map((channel) => `#${channel.name}`);
  const hidden = followers.hidden_count;
  if (hidden === 0) {
    return names.length === 0
      ? CATEGORY_ACCESS_WORDS.noneFollowing
      : names.join(", ");
  }
  if (names.length === 0) {
    return `${hidden} ${hidden === 1 ? "channel" : "channels"} you can't see`;
  }
  const unseen = `${hidden} you can't see`;
  return names.length === 1
    ? `${names[0]} and ${unseen}`
    : `${names.join(", ")}, and ${unseen}`;
}

/**
 * Change a category's two lists. `category` is the row the menu was opened
 * on; the live row from `GET /v1/channels/categories/list` replaces it as it
 * arrives, so a change saved here (or elsewhere) shows. `notify` is the
 * app's toast.
 */
export function useCategoryAccessEdit(
  category: ChapterCategoryRow,
  notify: (notice: Notice) => void,
) {
  const categoriesQuery = useCategories();
  const followersQuery = useCategoryFollowers(category.id);
  const optionsQuery = useChannelAccessOptions(true);
  const update = useUpdateCategory();

  const current =
    asRows<ChapterCategoryRow>(categoriesQuery.data).find(
      (each) => each.id === category.id,
    ) ?? category;
  const live = {
    who_can_see: current.who_can_see ?? null,
    who_can_post: current.who_can_post ?? null,
  };
  const rows = useHeldRowSaves(live);
  const options = useMemo(
    () => selectChannelAccessOptions(optionsQuery.data),
    [optionsQuery.data],
  );
  // `null` until it answers, so the row draws a line's shape (or the error
  // card), never "None".
  const following = followersQuery.data
    ? categoryFollowersLine(followersQuery.data)
    : null;

  const see = rows.shown<string[] | null>("who_can_see");
  const post = rows.shown<string[] | null>("who_can_post");

  async function send(
    field: keyof typeof FIELD_WORDS,
    value: string[] | null,
  ): Promise<boolean> {
    const error = await rows.save({ [field]: value }, () =>
      update.mutateAsync({ id: category.id, body: { [field]: value } }),
    );
    if (error) notify({ failed: true, line: CHANNEL_EDIT_WORDS.failed });
    return !error;
  }

  /**
   * Saves one list at once. Unlike Details, it offers no Undo (#7899
   * review): the server moves every channel whose lists equal the
   * category's at the time, so sending the old list back would also move a
   * channel set differently that happens to equal the new one.
   */
  async function change(
    question: ChannelAccessQuestion,
    value: string[] | null,
  ): Promise<boolean> {
    const field = question === "see" ? "who_can_see" : "who_can_post";
    const before = question === "see" ? see : post;
    if (sameChannelAccessList(before, value)) return true;
    // The API refuses an empty list; the pills never offer one.
    if (value !== null && value.length === 0) return false;
    const saved = await send(field, value);
    if (saved) notify({ line: CHANNEL_EDIT_WORDS.changed(FIELD_WORDS[field]) });
    return saved;
  }

  return {
    name: current.name,
    see,
    post,
    seePills: channelAccessPills(see, options),
    postPills: channelAccessPills(post, options),
    options,
    /** The roles are read; until then the pills can't be named. */
    known: optionsQuery.data !== undefined,
    failed: optionsQuery.isError && optionsQuery.data === undefined,
    retry: () => void optionsQuery.refetch(),
    /** The followers line; `null` until it answers. */
    following,
    /**
     * The followers read failed with nothing to show: the row draws the
     * error card with Try again, as the roles' failure does.
     */
    followingFailed: followersQuery.isError && following === null,
    followingError: followersQuery.error,
    retryFollowing: () => void followersQuery.refetch(),
    retryingFollowing: followersQuery.isFetching,
    busy: rows.busy,
    change,
  };
}
