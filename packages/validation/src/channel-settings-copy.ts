import type { ChatNotificationLevel } from "./chat-notification-defaults";

/**
 * Words a channel's settings say on both apps (#6031): its Details, New
 * channel and a category's Permissions. One module, so they can't drift.
 */
export const CHANNEL_SETTINGS_COPY = {
  name: "Name",
  description: "Description",
  category: "Category",
  /**
   * What someone may do in a channel, under the one name every list of who
   * may do what has (#9509), and its two answers.
   */
  permissions: "Permissions",
  canSee: "Can see",
  canPost: "Can post",
  /** Whether those two still follow the channel's category. */
  matchesCategory: "Matches category",
  /** A private channel's answers: its members decide, so there is nothing to pick. */
  privateSee: "Only people added",
  privatePost: "Everyone in it",
  /** A private channel made read-only before #3722 opens to everyone in it. */
  letEveryonePost: "Let everyone in it post",
  defaultNotifications: "Default notifications",
  defaultChannel: "Chapter default channel",
  defaultChannelLine:
    "On the web, Chat opens here when a member has no last channel.",
  leaveOutOfActivity: "Leave out of Activity",
  leaveOutOfActivityLine: "Its sign-up links never show as new.",
  defaultsFootnote: "A member's own notification level always wins.",
  /** A channel's album (#6438). */
  keepPhotoAlbum: "Keep a photo album",
  photoAlbumFailed: "Couldn't change the photo album.",
  reports: "Reports",
  saveFailed: "Couldn't save the channel.",
  nameRequired: "Name can't be empty.",
} as const;

/**
 * Whether a channel still follows its category's permissions, as
 * a status symbol in its Details (#7899 row 9): a green check, "Matches
 * Social", or a grey dash, "Set differently from Social", each word shown
 * on hover or a tap.
 */
export function categoryAccessStatus(
  categoryName: string,
  matches: boolean,
): { status: "done" | "excused"; word: string; detail?: string } {
  return matches
    ? {
        status: "done",
        word: `Matches ${categoryName}`,
        detail: "Changes to it reach this channel too.",
      }
    : { status: "excused", word: `Set differently from ${categoryName}` };
}

/** The row that puts a channel back on its category's answers. */
export function matchCategoryLabel(categoryName: string): string {
  return `Match ${categoryName}`;
}

/** A channel's menu, on its photo album (#6438): to open it, or to make it. */
export const CHANNEL_ALBUM_WORDS = {
  open: "Photo album",
  make: "Make a photo album",
  makeFailed: "Couldn't make the photo album.",
} as const;

/**
 * The muted line under "Keep a photo album" (#6438): which album the photos
 * go to while it's on, and, for a channel not everyone can see, that the
 * album is just as private (#6439 A). Off says nothing, since the label
 * already does.
 */
export function channelAlbumLine(state: {
  following: boolean;
  open: boolean;
  albumTitle: string | null;
}): string | null {
  if (!state.following || !state.albumTitle) return null;
  const goesTo = `Photos posted here go to “${state.albumTitle}”.`;
  return state.open ? goesTo : `${goesTo} Only people in this channel see it.`;
}

/**
 * The levels an officer can set as a channel's default (#2771), in the words
 * the member's own notification menu uses for the same levels.
 */
export const CHANNEL_DEFAULT_LEVEL_LABELS: Record<
  ChatNotificationLevel,
  string
> = {
  all: "Every message",
  mentions: "Only @mentions",
  off: "Mute",
};

/** "No officer default": the channel follows its built-in level, named in it. */
export function standardLevelLabel(builtIn: ChatNotificationLevel): string {
  return `Standard (${CHANNEL_DEFAULT_LEVEL_LABELS[builtIn]})`;
}
