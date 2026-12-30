import {
  can,
  canCreateChannel,
  isBetweenChapters,
  isDirectChannel,
  isGroupConversation,
  isOneToOne,
} from "@repo/validation";
import { isSystemChannel } from "./channel-start";
import { canHideConversation } from "./hide-conversation";

/**
 * One channel row's action menu, for both clients (owner, 2026-11-06): web
 * opens it on a right-click in the chat rail, mobile on a long press in the
 * channel list. This decides **which** actions a row offers and in what order;
 * each client draws its own menu and runs the actions itself.
 *
 * The rule the owner set: the menu is scoped to the member's permissions. A
 * member sees only what the server would let them do, so an officer row is
 * there only with `channels:manage`, the permission `PATCH` and
 * `DELETE /v1/channels/{id}` check. That part only hides what the server
 * would refuse anyway; it grants nothing.
 *
 * Leaving Edit and Delete off `#chapter-audit`, DMs and group DMs matches the
 * server: it refuses deleting or renaming the audit log (#3909), and refuses
 * every `PATCH` and the `DELETE` of a DM or group DM, which belong to their
 * members (#3633).
 *
 * A conversation between chapters is no chapter's to pin, change or delete,
 * so it offers only what is the member's own.
 */

/** The actions, in menu order. */
export type ChannelRowActionKey =
  | "mark-read"
  | "toggle-pin"
  | "notifications"
  | "details"
  | "copy-link"
  | "hide"
  | "edit"
  | "new-channel"
  | "arrange"
  | "delete"
  // The new look's own rows (#7899): a channel's pinned messages, a group
  // conversation's name, and leaving a group conversation.
  | "pinned-messages"
  // The channel's photo album: open it, or make it (#6438).
  | "photo-album"
  | "name"
  | "people"
  | "leave"
  // To Frapp's team: a conversation with someone at another chapter.
  | "report";

export const MARK_AS_READ_LABEL = "Mark as read";
export const CHANNEL_NOTIFICATIONS_LABEL = "Notifications";
export const COPY_CHANNEL_LINK_LABEL = "Copy link";
export const DELETE_CHANNEL_LABEL = "Delete channel";
/** A member's way into the channel's details (#7833). */
export const CHANNEL_DETAILS_LABEL = "Channel details";
/** An officer's: the same details, which they can change in place (#7833). */
export const EDIT_CHANNEL_LABEL = "Edit channel";
/** A new channel in the row's own category (#7833). */
export function newChannelHereLabel(categoryName: string | null): string {
  return categoryName ? `New channel in ${categoryName}` : "New channel";
}
/** Mobile's way into the chapter order (#3838); web drags in the rail itself. */
export const ARRANGE_CHANNELS_LABEL = "Arrange channels";

/** The permission behind Edit channel and Delete channel. */
export const MANAGE_CHANNELS_PERMISSION = "channels:manage";

export interface ChannelRowActionInput {
  channel: {
    type: string;
    name: string;
    hidden?: boolean | null;
    /**
     * The album the channel keeps, `null` for none. Left out where it isn't
     * known, which offers neither opening nor making one.
     */
    photo_album_id?: string | null;
    /** Someone at another chapter has written in it. */
    can_report?: boolean;
    /** How many texts are left before anyone answers, `null` once they have. */
    texts_left?: number | null;
    /** Everyone else has left it. */
    closed?: unknown;
  };
  /** The row is unread by the server's counts. Unknown counts are `false`. */
  unread: boolean;
  /**
   * Whether the row is pinned, or `null` when this surface offers no pin
   * control (no sidebar arrangement loaded).
   */
  pinned: boolean | null;
  /** The member's flattened permissions; `undefined` while unknown (closed). */
  permissions: readonly string[] | null | undefined;
  /**
   * What this surface can do beyond the shared core. Today's phone app
   * leaves Copy link out (it has no address bar), edits a channel in its own
   * sheet (#3838) and arranges the list on its own screen; the new look's
   * phone menu offers Copy link, as web's does (#7833).
   */
  surface: {
    copyLink: boolean;
    edit: boolean;
    arrange?: boolean;
    /**
     * The surface opens a channel's details from the row (#7833): a member
     * gets Channel details, an officer Edit channel (the same details, which
     * they can change), never both.
     */
    details?: boolean;
    /**
     * The surface makes a channel from the row, in its category (#7833),
     * offered only to who may also make one (`canCreateChannel`), as the +
     * over the list is.
     */
    newChannel?: boolean;
    /** The surface lists the conversation's pinned messages from here (#7899). */
    pinnedMessages?: boolean;
    /**
     * The surface names and leaves a group conversation from here (#7899):
     * "Name the conversation", and Leave, last, where a channel has Delete.
     */
    group?: boolean;
    /** The surface lists a conversation's people from here (#7899). */
    people?: boolean;
    /**
     * The surface opens and makes a channel's photo album from here: opening
     * it is everyone's who reads the channel, making it an officer's, as
     * `PUT /v1/albums/channels/{id}/album` checks. A locked channel's too,
     * since its album is only for the people in it.
     */
    photoAlbum?: boolean;
    /** The surface reports a conversation with someone at another chapter. */
    report?: boolean;
  };
}

export interface ChannelRowActionGroups {
  /** The member's own actions: read, pin, notifications, link, hide. */
  member: ChannelRowActionKey[];
  /** After a divider, the officer's: edit, arrange (mobile), then delete, last. */
  officer: ChannelRowActionKey[];
}

export function channelRowActions({
  channel,
  unread,
  pinned,
  permissions,
  surface,
}: ChannelRowActionInput): ChannelRowActionGroups {
  if (isBetweenChapters(channel)) {
    const own: ChannelRowActionKey[] = [];
    if (unread) own.push("mark-read");
    own.push("notifications");
    const outside = isOneToOne(channel);
    const group = surface.group === true && isGroupConversation(channel);
    // A name reaches people who never answered, so it waits for one who has.
    if (group && !channel.closed && typeof channel.texts_left !== "number")
      own.push("name");
    if (surface.people && !outside) own.push("people");
    if (surface.copyLink) own.push("copy-link");
    if (group) own.push("leave");
    if (canHideConversation(channel) && !channel.hidden) own.push("hide");
    if (surface.report && outside && channel.can_report) own.push("report");
    return { member: own, officer: [] };
  }
  // A system channel (`#chapter-audit`, the audit log's mirror) offers no
  // Edit or Delete: deleting it by a stray right-click would take the
  // chapter's record with it. Chat settings can still reach it deliberately.
  const chapterChannel = !isDirectChannel(channel) && !isSystemChannel(channel);
  const manages =
    chapterChannel && can(MANAGE_CHANNELS_PERMISSION, permissions);

  const member: ChannelRowActionKey[] = [];
  if (unread) member.push("mark-read");
  // A hidden DM offers no pin: hiding outranks pinning
  // (`spec/behavior/chat/README.md` § Sidebar arrangement).
  if (pinned !== null && !channel.hidden) member.push("toggle-pin");
  member.push("notifications");
  if (surface.pinnedMessages) member.push("pinned-messages");
  if (
    surface.photoAlbum &&
    chapterChannel &&
    (channel.photo_album_id || (channel.photo_album_id === null && manages))
  )
    member.push("photo-album");
  if (surface.group && channel.type === "GROUP_DM") {
    member.push("name");
    if (surface.people) member.push("people");
    if (!channel.hidden) member.push("leave");
  }
  if (
    surface.details &&
    !isDirectChannel(channel) &&
    !(manages && surface.edit)
  )
    member.push("details");
  if (surface.copyLink) member.push("copy-link");
  if (canHideConversation(channel) && !channel.hidden) member.push("hide");

  const officer: ChannelRowActionKey[] = [];
  if (manages) {
    if (surface.edit) officer.push("edit");
    if (surface.newChannel && canCreateChannel(permissions))
      officer.push("new-channel");
    // Mobile has no drag in the list itself, so it offers the Arrange
    // channels screen (#3838). Web drags rows in the rail.
    if (surface.arrange) officer.push("arrange");
    officer.push("delete");
  }
  return { member, officer };
}

/** The Delete channel confirmation, shared with Chat settings. */
export function deleteChannelConfirmTitle(name: string): string {
  return `Delete #${name}?`;
}
export const DELETE_CHANNEL_CONFIRM_BODY =
  "Every message, attachment, and pin in this channel is removed. This cannot be undone.";

/**
 * Deleting a channel asks for its name, typed exactly (Paul, #3838:
 * "deleting a channel should be harder"), the way GitHub asks before deleting
 * a repository. Both clients keep Delete disabled until it matches.
 */
export function deleteChannelTypeLabel(name: string): string {
  return `Type ${name} to confirm`;
}

/** Whether the typed text names the channel: exact, case and all. */
export function deleteChannelNameMatches(typed: string, name: string): boolean {
  return typed === name;
}
