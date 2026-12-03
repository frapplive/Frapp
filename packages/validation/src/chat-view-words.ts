/**
 * The words of the new Frapp's chat (cutover Stage 2, #6450), read by web
 * and the phone so the same moment says the same thing on both (P6.5).
 *
 * The boards they come from: R6Chat (a channel), R6Menu (the menu on a
 * message), R6Composer (the composer, state by state), R6DMs (Messages) and
 * R15Messages (your own message, editing, deleting, a channel only some
 * roles post in). Chat lines are the members' own words; these are Frapp's.
 */

/**
 * The menu on a message (R6Menu, R15Messages): five rows, then More for the
 * rest, with Report last. On your own message Edit takes Reply's place and
 * Delete takes Report's.
 */
export const MESSAGE_MENU_WORDS = {
  react: "Add a reaction",
  reply: "Reply",
  replyInThread: "Reply in a thread",
  forward: "Forward",
  copyText: "Copy text",
  save: "Save",
  saved: "Remove from saved",
  more: "More",
  pin: "Pin to the channel",
  unpin: "Unpin",
  remindMe: "Remind me",
  markUnread: "Mark unread from here",
  copyLink: "Copy link",
  report: "Report",
  edit: "Edit",
  delete: "Delete",
  /** The menu's name, for a screen reader. */
  menuLabel: "Message actions",
  copied: "Copied",
  linkCopied: "Link copied",
  copyFailed: "Couldn't copy. Select the text instead.",
} as const;

/** A message in the conversation. */
export const MESSAGE_WORDS = {
  /** Beside the time of a message its sender changed (R15Messages). */
  edited: "Edited",
  /** What a deleted message leaves in its place, so replies still make sense. */
  deleted: "Deleted",
  /** The line between what was read and what is new (R6Chat). */
  newDivider: "New",
  /** A message the outbox couldn't send: it stays, with two ways on. */
  notSent: "Not sent",
  retry: "Retry",
  discard: "Delete",
  /** A reply whose message isn't in what is loaded. */
  originalNotLoaded: "Original message not loaded",
  /** The reply count under a message that started a thread (R6Chat). */
  replies: (count: number) => (count === 1 ? "1 reply" : `${count} replies`),
  /** "Last reply at 7:31 PM", beside the count. */
  lastReplyAt: (time: string) => `Last reply at ${time}`,
  /** A reaction's chip, for a screen reader: "2 reacted with" and the emoji. */
  reactedWith: (count: number, emoji: string) =>
    `${count} reacted with ${emoji}`,
  /** Over a copy of a message from somewhere else. */
  forwarded: "Forwarded",
  /** A message the outbox hasn't confirmed yet, for a screen reader. */
  sending: "Sending",
  /** A photo, opened full size. */
  openPhoto: (name: string) => `Open ${name}`,
  /** Files that didn't load beside their message. */
  filesFailed: (count: number) =>
    count === 1 ? "The file didn't load." : `The ${count} files didn't load.`,
  /** The row that holds back messages from a member you blocked. */
  hiddenCount: (count: number) =>
    count === 1
      ? "1 message from a member you blocked is hidden."
      : `${count} messages from members you blocked are hidden.`,
} as const;

/** The emoji picker, for a reaction or the composer. */
export const CHAT_PICKER_WORDS = {
  emoji: "Emoji",
  searchEmoji: "Search emoji",
  noEmoji: "No emoji match.",
} as const;

/** The channel's header and its states (R6Chat). */
export const CHANNEL_VIEW_WORDS = {
  /** "47 members" beside the channel's name. */
  memberCount: (count: number) =>
    count === 1 ? "1 member" : `${count} members`,
  loading: "Loading the messages",
  failed: "The messages didn't load",
  olderFailed: "Older messages didn't load.",
  tryAgain: "Try again",
  /** A conversation with nothing in it yet. */
  empty: "No messages yet.",
  /** Where the newest are, once you have scrolled up. */
  jumpToLatest: "Jump to the latest",
  /** A channel the member's chapter list no longer has. */
  gone: "This conversation isn't here anymore.",
  /** The conversation's region, for a screen reader. */
  conversation: (name: string) => `Messages in ${name}`,
} as const;

/** The composer (R6Composer, R15Messages). */
export const COMPOSER_WORDS = {
  /** The field's placeholder in a channel: "Message # Brothers". */
  channelPlaceholder: (name: string) => `Message # ${name}`,
  /** And in a direct conversation: "Message Maya Kim". */
  personPlaceholder: (name: string) => `Message ${name}`,
  send: "Send",
  /** Send, greyed, says why under the pointer. */
  nothingToSend: "Write something first",
  emoji: "Emoji",
  /** The strip over the field while you answer a message. */
  replyingTo: "Replying to",
  stopReplying: "Stop replying",
  /** The strip over the field while you change your own message. */
  editing: "Editing your message",
  stopEditing: "Stop editing",
  saveEdit: "Save",
  /** Said in place of the field where the member can't post (R15Messages). */
  readOnly: (name: string) => `Only some roles post in # ${name}`,
  /**
   * A slash command or a question for Frapp, held: the new chat can't do
   * either yet (#6450), and the channel would see the words as a message.
   */
  notHereYet:
    "Commands and questions for Frapp aren't in the new chat yet. Turn the preview off to send this.",
  /** Offline, a message waits and sends once the app is back. */
  offlineQueued: "You're offline. Messages send when you're back.",
} as const;

/** The Messages page (R6DMs): direct conversations, newest first. */
export const MESSAGES_PAGE_WORDS = {
  title: "Messages",
  search: "Search people and conversations",
  /** The compose symbol in the header: a new conversation. */
  newMessage: "New message",
  none: "No conversations yet.",
  noMatch: "No conversations match.",
  loading: "Loading your conversations",
  failed: "Your conversations didn't load",
  /** With no conversation chosen, beside the list. */
  pick: "Pick a conversation.",
} as const;
