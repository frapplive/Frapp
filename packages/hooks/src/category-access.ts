import { useMemo } from "react";
import { SIDE_PANE_WORDS, sameChannelAccessList } from "@repo/validation";
import {
  matchesCategoryAccess,
  selectChannelAccessOptions,
  takesChannelAccessLists,
  type ChannelAccessQuestion,
} from "./channel-access";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessPills,
  type ChannelEditNotice,
} from "./channel-details-edit";
import { CATEGORY_MENU_WORDS } from "./channel-row-menu";
import { asRows, type ChapterCategoryRow } from "./chapter-channels";
import { useHeldRowSaves } from "./held-row-saves";
import {
  useCategories,
  useChannelAccessOptions,
  useChannels,
  useUpdateCategory,
} from "./use-chat";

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
 * channels as a fact row, as today's editor did before Save.
 */

/** A `GET /v1/channels` row, as far as this reads it. */
type ChannelRow = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  is_audit_log?: boolean;
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
};

export const CATEGORY_ACCESS_WORDS = {
  /** The menu row that opens it, and its title. */
  title: CATEGORY_MENU_WORDS.access,
  /** The dialog's and the sheet's head: "Who can see and post in Rush". */
  titleFor: (name: string) => `${CATEGORY_MENU_WORDS.access} in ${name}`,
  whoCanSee: SIDE_PANE_WORDS.whoCanSee,
  whoCanPost: SIDE_PANE_WORDS.whoCanPost,
  /** The fact row naming the channels a change also moves. */
  // Only the channels the viewer can read: `GET /v1/channels` leaves out the
  // rest, which still move with the category (#7899 review).
  following: "Channels you can see that follow it",
  noneFollowing: "None",
  done: "Done",
  loadFailed: "Couldn't load the roles.",
} as const;

/** Each list's name in its toast line ("Who can see changed"). */
const FIELD_WORDS = {
  who_can_see: SIDE_PANE_WORDS.whoCanSee,
  who_can_post: SIDE_PANE_WORDS.whoCanPost,
} as const;

/**
 * The channels in a category that follow it: those that take lists (not a
 * private channel, not the audit log) and whose two lists equal the
 * category's. A change to the category moves exactly these.
 */
export function categoryFollowers(
  channels: readonly ChannelRow[],
  category: Pick<ChapterCategoryRow, "id" | "who_can_see" | "who_can_post">,
): string[] {
  return channels
    .filter(
      (channel) =>
        channel.category_id === category.id &&
        takesChannelAccessLists(channel) &&
        matchesCategoryAccess(
          channel.who_can_see ?? null,
          channel.who_can_post ?? null,
          category,
        ),
    )
    .map((channel) => channel.name)
    .sort((a, b) => a.localeCompare(b));
}

/** "#general, #rush", or the none word. */
export function categoryFollowersLine(names: readonly string[]): string {
  return names.length === 0
    ? CATEGORY_ACCESS_WORDS.noneFollowing
    : names.map((name) => `#${name}`).join(", ");
}

/**
 * Change a category's two lists. `category` is the row the menu was opened
 * on; the live row from `GET /v1/channels/categories/list` replaces it as it
 * arrives, so a change saved here (or elsewhere) shows. `notify` is the
 * app's toast.
 */
export function useCategoryAccessEdit(
  category: ChapterCategoryRow,
  notify: (notice: ChannelEditNotice) => void,
) {
  const categoriesQuery = useCategories();
  const channelsQuery = useChannels();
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
  const following = useMemo(
    () => categoryFollowers(asRows<ChannelRow>(channelsQuery.data), current),
    [channelsQuery.data, current],
  );

  const see = rows.shown<string[] | null>("who_can_see");
  const post = rows.shown<string[] | null>("who_can_post");

  async function send(
    field: keyof typeof FIELD_WORDS,
    value: string[] | null,
  ): Promise<boolean> {
    const error = await rows.save({ [field]: value }, () =>
      update.mutateAsync({ id: category.id, body: { [field]: value } }),
    );
    if (error) notify({ line: CHANNEL_EDIT_WORDS.failed });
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
    following,
    busy: rows.busy,
    change,
  };
}
