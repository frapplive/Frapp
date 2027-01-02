/**
 * The words of the new Frapp's chat (cutover Stage 2, #6450), read by web
 * and the phone so the same moment says the same thing on both.
 *
 * The boards they come from: R6Chat (a channel), R6Menu (the menu on a
 * message), R6Composer (the composer, state by state), R6DMs (Messages) and
 * R15Messages (your own message, editing, deleting, a channel only some
 * roles post in). Chat lines are the members' own words; these are Frapp's.
 */

import { OFFLINE_WORD, moreLabel } from "./component-words";

/** What can be done about who sent a message, beside reporting it. */
type AboutSender = { timeOut: boolean; mute: boolean; block: boolean };

/**
 * The menu on a message (R6Menu, R15Messages): five rows, then More for the
 * rest, with Report last. On your own message Edit takes Reply's place and
 * Delete takes Report's.
 */
export const MESSAGE_MENU_WORDS = {
  react: "Add a reaction",
  reply: "Reply",
  /** Opens the message's thread beside the conversation (R6Menu, R6Thread). */
  replyInThread: "Reply in a thread",
  copyText: "Copy text",
  /** The same two in a word, side by side at the head of the phone's menu. */
  tileThread: "Thread",
  tileCopy: "Copy",
  /**
   * A photo message's own photos to the computer, on web and the desktop app
   * (#7567): Download, the photo viewer's word for it (`PHOTOS_COPY.download`).
   */
  downloadPhotos: (count: number) =>
    count === 1 ? "Download photo" : `Download ${count} photos`,
  /**
   * The same on the phone: to the camera roll, named as the member's phone
   * names it ("Photos" on iOS, "your gallery" on Android), as the photo
   * viewer's Save says it.
   */
  savePhotos: (count: number, place: string) =>
    count === 1 ? `Save to ${place}` : `Save ${count} photos to ${place}`,
  pin: "Pin to the channel",
  unpin: "Unpin",
  markUnread: "Mark unread from here",
  markUnreadFailed: "Couldn't mark it unread.",
  copyLink: "Copy link",
  /** Asks where, then opens that conversation with the message waiting (#6524). */
  forward: "Forward",
  /** Puts the message's words on the channel's next meeting's agenda (#7689). */
  addToAgenda: "Add to agenda",
  /** Opens when to be reminded of the message; only you see it (R6Menu). */
  remindMe: "Remind me",
  /** The last row under Remind me: your own day and time. */
  remindPick: "Pick a day and time",
  report: "Report",
  /**
   * The phone's one row for what is done about who sent it, which opens
   * them, each said in it.
   */
  about: ({ timeOut, mute, block }: AboutSender) => {
    const [last, ...rest] = [
      block && "block",
      mute && "mute",
      timeOut && "time out",
    ].filter((word) => typeof word === "string");
    return [["Report", ...rest.reverse()].join(", "), last].join(" or ");
  },
  /** Opens the flags (#3921): Important first, then the lighter ones. */
  flag: "Flag",
  /** Takes a flag off, at the foot of Flag's choices. */
  removeFlag: "Remove flag",
  /** Puts `@Name` for the sender in the composer's draft. */
  mention: "Mention",
  /** The sender takes the link card off their message (#4806). */
  removePreview: "Remove preview",
  edit: "Edit",
  delete: "Delete",
  /** The menu's name, for a screen reader. */
  menuLabel: "Message actions",
  copied: "Copied",
  linkCopied: "Link copied",
  copyFailed: "Couldn't copy. Select the text instead.",
} as const;

/** Remind me's own day and time: a short dialog (R6Menu). */
export const REMINDER_WORDS = {
  failed: "Couldn't set the reminder.",
  title: "Remind me",
  day: "Day",
  time: "Time",
  set: "Set the reminder",
  /** Why Set can't be pressed yet. */
  needsBoth: "Day and time needed",
} as const;

const THIS_PHOTO = "this photo";

/** "4 of 2,432". */
const placeOf = (place: number, total: number) =>
  `${place.toLocaleString()} of ${total.toLocaleString()}`;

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
  /** The same said somewhere else in the app: "Not sent in #general". */
  notSentIn: (channel: string) => `Not sent in ${channel}`,
  notSentTo: (person: string) => `Not sent to ${person}`,
  /** The phone let go of a photo before it was up. */
  photoGone: "Not sent. One of its photos is no longer on this phone.",
  /** Or of a video (#9544). */
  videoGone: "Not sent. One of its videos is no longer on this phone.",
  retry: "Retry",
  discard: "Delete",
  /**
   * A reply's quote of a message further back than what is loaded (#8205):
   * a press reads back for it, so it names the message, never the load.
   */
  earlierMessage: "Earlier message",
  /** The reply count under a message that started a thread (R6Chat). */
  replies: (count: number) => (count === 1 ? "1 reply" : `${count} replies`),
  /**
   * "Last reply at 7:31 PM", "Last reply yesterday", "Last reply Friday",
   * beside the count: `when` is `formatLastReplyWhen`'s words.
   */
  lastReplyAt: (when: string) => `Last reply ${when}`,
  /** A reaction's chip, for a screen reader: "2 reacted with" and the emoji. */
  reactedWith: (count: number, emoji: string) =>
    `${count} reacted with ${emoji}`,
  /**
   * A reaction carried over from an imported archive (Discord, #7870): its
   * total only, since who reacted wasn't imported, so it can't be pressed.
   */
  importedReaction: (count: number, emoji: string) =>
    `${count} reacted with ${emoji} in the imported archive`,
  /** After a message's words, where it is pinned (#2872). */
  pinned: "Pinned",
  /**
   * A reply's quote, for a screen reader: "Replying to Sam: see you at 7",
   * or "Replying to: Earlier message" where it names no one.
   */
  replyingTo: (name: string | null, words: string) =>
    name ? `Replying to ${name}: ${words}` : `Replying to: ${words}`,
  /** A reply's quote as a control (#8205): it goes to the message it answers. */
  goToOriginal: "Go to the original message",
  /** The row's action that opens its sender's page (#3726). */
  openProfileAction: "Open profile",
  /** A sender's face, which opens their profile (#3726). */
  openProfile: (name: string) => `Open ${name}'s profile`,
  /** A message the outbox hasn't confirmed yet, for a screen reader. */
  sending: "Sending",
  /** A message that pings the viewer, for a screen reader (its row is tinted). */
  mentionsYou: "Mentions you",
  /** A photo's tile, which opens it in the photo viewer. */
  openPhoto: (name: string) => `Open ${name}`,
  /** A video's tile, which opens it in the viewer and plays it (#8280). */
  playVideo: (name: string, length: string | null) =>
    length ? `Play ${name}, ${length}` : `Play ${name}`,
  /** In the viewer, where a video that can't play would be. */
  videoFailed: "Couldn't play this video. Download it instead.",
  /** The photo viewer's place among a message's photos: "2 of 3". */
  photoPlace: (place: number, total: number) => placeOf(place, total),
  previousPhoto: "Previous photo",
  nextPhoto: "Next photo",
  /** The web viewer's sides, when what they step to is a video (#8280). */
  previousVideo: "Previous video",
  nextVideo: "Next video",
  /** What the phone viewer's close and "..." are named for (#8280). */
  thisPhoto: THIS_PHOTO,
  /** The photo viewer's "..." (#8280): Reply and Go to message. */
  photoMore: moreLabel(THIS_PHOTO),
  /** Its row that closes the viewer on the message the photo came in. */
  photoGoTo: "Go to message",
  /** The phone viewer's Share (#8280): the system's share sheet, with the photo. */
  photoShare: "Share",
  photoShareFailed: "Couldn't share the photo.",
  videoShareFailed: "Couldn't share the video.",
  /** A thumbnail under the photo viewer: "Photo 2 of 3". */
  showPhoto: (place: number, total: number) => `Photo ${placeOf(place, total)}`,
  /** The same, for a video's thumbnail (#8280). */
  showVideo: (place: number, total: number) => `Video ${placeOf(place, total)}`,
  /** A link in a message's words, as a screen reader's action on the phone. */
  openLink: (words: string) => `Open ${words}`,
  /** Files that didn't load beside their message. */
  filesFailed: (count: number) =>
    count === 1 ? "The file didn't load." : `The ${count} files didn't load.`,
  /**
   * A message's photos, videos and files, read in its row's label on the
   * phone: "Photo", "3 photos, Video, minutes.pdf". `files` is their names
   * once read, or how many there are before.
   */
  attached: (
    photos: number,
    files: number | readonly string[],
    videos: number = 0,
  ) =>
    [
      photos === 0 ? null : photos === 1 ? "Photo" : `${photos} photos`,
      videos === 0 ? null : videos === 1 ? "Video" : `${videos} videos`,
      typeof files === "number"
        ? files === 0
          ? null
          : files === 1
            ? "1 file"
            : `${files} files`
        : files.join(", ") || null,
    ]
      .filter(Boolean)
      .join(", "),
  /** A GIF in a message, for a screen reader: "GIF: Happy dance". */
  gif: (title: string) => (title ? `GIF: ${title}` : "GIF"),
  /** The mark on a GIF held still (Play GIFs automatically is off). */
  gifBadge: "GIF",
  /**
   * A still GIF's hint on web, where hover or focus plays it, and a press
   * (a tap on a touch screen) plays or stops it.
   */
  gifStillHint: "Plays while hovered or focused. Press to play or stop.",
  playGif: "Plays the GIF",
  pauseGif: "Pauses the GIF",
  /** The GIF's tap, as a screen reader's action on the phone's row. */
  playGifAction: "Play GIF",
  pauseGifAction: "Pause GIF",
  /** A message's file whose link wouldn't open. */
  fileOpenFailed: "Couldn't open that file.",
  /** The row that holds back messages from a member you blocked. */
  hiddenCount: (count: number) =>
    count === 1
      ? "1 message from a member you blocked is hidden."
      : `${count} messages from members you blocked are hidden.`,
} as const;

/**
 * Who reacted to a message, on the new phone chat (#6627): the sheet a
 * long-press on a reaction chip opens, a tab per emoji over the people.
 * Today's phone chat (#6635) draws the same words from its own frozen copy.
 */
export const REACTORS_WORDS = {
  title: "Reactions",
  /** The first view: everyone, with what each reacted with. */
  all: "All",
  /** The viewer's own row, first in every view. */
  you: "You",
  /** A row on All, for a screen reader: "Alex Brandt, 👍 🎉". */
  row: (name: string, emojis: string) => `${name}, ${emojis}`,
} as const;

/**
 * The cards in a conversation (R6Cards): an event, a poll and a task, each
 * led by its type line. `@repo/chat-core/card-lines` puts their lines
 * together from these, for web and the phone.
 */
export const CHAT_CARD_WORDS = {
  event: "Event",
  poll: "Poll",
  /** A poll that takes more than one pick, after "Poll" in its type line. */
  pickAny: "Pick any",
  task: "Task",
  /** The type line with what kind of it: "Event · Brotherhood". */
  typed: (kind: string, detail: string) => `${kind} · ${detail}`,
  openEvent: "Open event",
  /**
   * An event card the API answers 404 for: deleted since, or aimed at roles
   * the viewer isn't in, which the API won't tell apart.
   */
  eventUnavailable: "This event isn't available.",
  /** Who checked in, for an officer who can see the roster. */
  checkedIn: (count: number) => `${count} checked in`,
  /** "24 of 47 voted", or "24 voted" while the count of members is unknown. */
  voted: (count: number, of: number | null) =>
    of === null ? `${count} voted` : `${count} of ${of} voted`,
  noVotes: "No votes yet",
  closed: "Closed",
  /** A poll that closes only when its maker closes it. */
  noEndDate: "No end date",
  /** An option for a screen reader: "april 11, 14 votes, 30%". */
  option: (label: string, count: number, share: number) =>
    `${label}, ${count} ${count === 1 ? "vote" : "votes"}, ${share}%`,
  /** An option's count and its share beside it, as today's card writes it: "2 · 67%". */
  tally: (count: number, share: number) => `${count} · ${share}%`,
  /** How far through its subtasks a task is: "2 of 5 subtasks". */
  subtasks: (progress: string) => `${progress} subtasks`,
  /** What a task asks for when it is marked done. */
  proof: {
    photo: "A photo when done",
    link: "A link when done",
  },
  /** Whose task it is: "For Devin Okafor", or "For you" (`null`). */
  assignedTo: (name: string | null) =>
    name === null ? "For you" : `For ${name}`,
  /** A card's button while there is no connection: its hover word. */
  offline: OFFLINE_WORD,
  /** A Confirm the server refused, when it says nothing better. */
  confirmFailed: "Couldn't confirm the task.",
  /** Reads the Polls check again after it failed. */
  retry: "Try again",
} as const;

/**
 * A card waiting inside the composer's box until Send (#8187): a poll, task,
 * event or GIF the plus made, or a task, event, minutes or document sent
 * here from its own menu. Its buttons name the thing (hover words, 2 to 4
 * words); its form says Update once it is open again.
 */
export const COMPOSER_CARD_WORDS = {
  /** What each card is called on its buttons: "Edit poll", "Remove GIF". */
  thing: {
    poll: "poll",
    task: "task",
    event: "event",
    gif: "GIF",
    document: "document",
    minutes: "minutes",
  },
  edit: (thing: string) => `Edit ${thing}`,
  remove: (thing: string) => `Remove ${thing}`,
  open: (thing: string) => `Open ${thing}`,
  /** A GIF's pencil picks another. */
  changeGif: "Change GIF",
  /**
   * Beside a plus row greyed while a card waits: one card per message, as
   * "Send the photo first" says for photos.
   */
  sendFirst: (thing: string) => `Send the ${thing} first`,
  /** The field's placeholder while a card waits. */
  placeholder: "Add a message",
  /** The plus form's main button: it adds to the message, makes nothing yet. */
  addToMessage: "Add to message",
  /** The same form, opened again from the card. */
  update: "Update",
  /** Why Update is grey: the form is as the card already is. */
  unchanged: "Nothing changed",
  editTitle: {
    poll: "Edit poll",
    task: "Edit task",
    event: "Edit event",
  },
  /**
   * A waiting poll's close, counted from Send ("Closes in 1 hour"): its
   * time is set when it posts, not when it was added.
   */
  closesIn: (choice: string) => `Closes in ${choice}`,
  /** Over the box when a card's Send failed: the card and words stay. */
  couldntSend: "Couldn't send",
  retry: "Retry",
  /** Send, greyed while the card's form is open. */
  stillEditing: "Still editing",
  /** A shared document: how many here can't open it. */
  cantOpen: (count: number, of: number) =>
    `${count} of ${of} here can't open this`,
  document: "Document",
  minutes: "Minutes",
  /** A document card for a reader who can't open it: no name, no folder. */
  privateDocument: "Private document",
  /** A sent document card's link, for a reader who can open it. */
  openDocument: "Open",
  /**
   * A shared event's card for a reader it doesn't invite (#8279): a lock, no
   * name, day, place or points.
   */
  privateEvent: "Private event",
  notInvited: "You aren't invited to this one",
  /**
   * Over a waiting event that leaves someone here out (#8279). One person is named; more are counted.
   */
  personNotInvited: (name: string) => `${name} isn't invited.`,
  someNotInvited: (count: number, of: number) =>
    `${count} of ${of} here aren't invited.`,
  /**
   * Over an event made here that someone was left out of: it doesn't exist
   * yet, so who isn't known, only that some may see it as private.
   */
  madeNotInvited: "Anyone here it doesn't invite will see a private event.",
  /** The line's button for a member who may add people to the event. */
  invite: "Invite",
  /** The line's button when several are left out: their names, and Invite. */
  seeWho: "See who",
  noAccess: "You don't have access",
  /** The row beside Copy link on every Frapp item (#8187). */
  sendInChat: "Send in chat",
  /** What Send in chat's picker asks: only where, as Forward's does. */
  pickerTitle: "Send to",
  /** A card that can't wait here (the member can't post in the chat picked). */
  unavailable: "You can't send that here.",
} as const;

/**
 * The sheet a waiting event's Invite opens (#8279): who isn't invited, and
 * how to add them. Required only for a member who may set requirements.
 */
export const EVENT_INVITE_WORDS = {
  title: (who: string, event: string) => `Invite ${who} to ${event}?`,
  /** The phone sheet's one-line head, with the event under it. */
  titleShort: (who: string) => `Invite ${who}?`,
  /** The people left out, counted: "3 people". */
  people: (count: number) => (count === 1 ? "1 person" : `${count} people`),
  /** Who the people are, when there are several: "Ana, Ben and 2 more". */
  names: (list: string) => `Not invited: ${list}`,
  /** The list for a member who can't invite: who will see it as private. */
  seeOnlyTitle: (count: number) =>
    count === 1
      ? "1 person here isn't invited"
      : `${count} people here aren't invited`,
  seeOnlyLine: "They'll see a private event: no name, day, place or points.",
  /** What the Optional and Required choice answers, for a screen reader. */
  inviteAs: "Invite as",
  optional: "Optional",
  optionalLine: "Can come; no points lost for missing it",
  required: "Required",
  requiredLine: "Counts like it does for the rest of the list",
  inviteWho: (who: string) => `Invite ${who}`,
  notNow: "Not now",
  done: "Done",
  /** After the write; the line under the card clears on its own. */
  invited: (who: string) => `Invited ${who}`,
  failed: "Couldn't invite them.",
} as const;

/** The emoji picker, for a reaction or the composer. */
export const CHAT_PICKER_WORDS = {
  emoji: "Emoji",
  searchEmoji: "Search emoji",
  noEmoji: "No emoji match.",
  /** The panel's chunk didn't arrive. */
  didntLoad: "The emoji didn't load",
  /** The heading over a search's matches. */
  searchResults: "Search results",
  /** Their own emoji, Slack's and WhatsApp's first section. */
  frequent: "Frequently used",
  /** The row of section symbols along the picker's foot. */
  sections: "Emoji sections",
  /** The hand beside the search, and the tones it opens. */
  skinTone: "Skin tone",
  skinToneNamed: (tone: string) => `Skin tone: ${tone}`,
  /** The default yellow, then lightest to darkest (`SkinTone` 0 to 5). */
  skinTones: [
    "Default",
    "Light",
    "Medium-light",
    "Medium",
    "Medium-dark",
    "Dark",
  ],
  /** One of the toolbar's quick reactions: "React with thumbs up". */
  reactWith: (name: string) => `React with ${name}`,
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
  /** A channel the member's chapter list no longer has. */
  gone: "This conversation isn't here anymore.",
  /** The conversation's region, for a screen reader. */
  conversation: (name: string) => `Messages in ${name}`,
} as const;

/** A chapter's channel list: web's sidebar and the phone's Chat tab (R6Side). */
export const CHANNEL_LIST_WORDS = {
  /** The heading over channels in no category (R6Side, day one). */
  channels: "Channels",
  list: "Channels",
  failed: "The channels didn't load",
  loading: "Loading the channels",
  none: "No channels yet.",
  /** What the phone's list shows, as the word beside Chat's title (#9142). */
  everything: "Everything",
  unread: "Unread",
  notMuted: "Not muted",
  /** The group of a conversation's thread rows under it (#5277), spoken. */
  threadsIn: (conversation: string) => `Threads in ${conversation}`,
} as const;

/**
 * The channel list's pills while an unread channel is scrolled out of view
 * that way (#6045, #7872), the same words on both apps: a press scrolls to
 * the nearest one.
 */
export const UNREAD_JUMP_WORDS = {
  above: "Unread above",
  below: "Unread below",
} as const;

/** A count as a badge draws it, on both apps: "7", "99+". */
export function countLabel(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** "Show all 61": back from Unread only to the whole list. */
export function showAllLabel(count: number): string {
  return `Show all ${count}`;
}

/**
 * The new chat's slash commands (#7873): the `/` list over the box, and the
 * lines over it when a typed command can't run, each naming the command.
 * Short, as every line over the box is: the words stay in the box, so none
 * says so.
 */
export const SLASH_WORDS = {
  /** The `/` list's name for a screen reader. */
  list: "Commands",
  /**
   * A command's choices that came back after the box moved on (#5985): its
   * heading ("Several prospects match "Jake Smith"") and what to do.
   */
  pickAgain: (title: string) => `${title}. Send it again to pick one.`,
  /** A command the new chat doesn't run (recruitment's, while it waits). */
  notHere: (token: string) => `/${token} isn't in the new chat yet`,
  /** A command typed where it can't run: a thread, a forward's note. */
  cantRunHere: (token: string) => `/${token} runs in a channel's own box`,
  /** Offline, for a command that doesn't queue as a message does. */
  needsConnection: (token: string) => `/${token} needs a connection`,
  /** The chapter's modules haven't answered yet. */
  checking: (token: string) =>
    `Still checking if /${token} is on. Try again in a moment.`,
  /** The chapter's modules didn't load. */
  couldntCheck: (token: string) =>
    `Couldn't check if /${token} is on. Try again in a moment.`,
  off: (token: string) => `/${token} is turned off for your chapter`,
  offBeta: (token: string) => `/${token} is off during the beta`,
  cantAnnounce: "You can't post announcements",
  noFiles: (token: string) => `/${token} can't carry files. Remove them first.`,
  noReply: (token: string) =>
    `/${token} can't be a reply. Close the reply first.`,
  /** A command with nothing after it that has no form to open. */
  writeAs: (token: string, usage: string) => `Write it as /${token} ${usage}`,
  /** A role that can't make the thing a form would open for. */
  cantMake: (token: string) => `Your role can't use /${token}`,
  didntRun: (token: string) => `/${token} didn't run.`,
  /** The answer was lost, so it may or may not have run. */
  unconfirmed: (token: string) =>
    `Couldn't confirm /${token} ran. Check before you send it again.`,
  /** Its Retry settled nothing either: no answer, or a refusal. */
  stillUnconfirmed: "Still couldn't confirm these points.",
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
  /** In the box over the words while you answer a message (`composerQuote`). */
  replyingTo: "Replying to",
  stopReplying: "Stop replying",
  /** And while you change your own message. */
  editing: "Editing your message",
  stopEditing: "Stop editing",
  saveEdit: "Save",
  /**
   * And while a message waits to be forwarded here
   * (#6524): "Forwarding from Maya Kim", or the first alone where
   * its author can't be named.
   */
  forwarding: "Forwarding a message",
  forwardingFrom: "Forwarding from",
  stopForwarding: "Don't forward",
  /** Over the field while a forward waits offline: it has no outbox. */
  forwardOffline:
    "You're offline. You can forward this once you're back online.",
  /** Said in place of the field where the member can't post (R15Messages). */
  readOnly: "Only some roles post here.",
  /** The plus at the field's start, and web's menu (R6Composer). */
  add: "Add to the message",
  photo: "Photo",
  gif: "GIF",
  /**
   * The phone's photo library, where the keyboard is while the plus is open
   * (#9544): its chips, and what makes it the whole screen and brings it
   * back. `photos` is its name to a screen reader too.
   */
  camera: "Camera",
  photos: "Photos",
  showAll: "Show all photos",
  done: "Done",
  /** A video waiting in the phone's box, which has no file name: "Video 2". */
  video: "Video",
  /** The plus where a GIF is all it holds: a thread's reply. */
  sendGif: "Send a GIF",
  /** A photo or file waiting in the box: "Remove beach.jpg". */
  removeFile: (name: string) => `Remove ${name}`,
  /** Its name for a screen reader while it uploads. */
  uploading: (name: string) => `${name}, uploading`,
  /**
   * The tile holding a pick's place once the library or camera has closed,
   * while its photos are still coming into the box. Camera and Photos say it
   * when pressed meanwhile.
   */
  photosComing: "Adding photos",
  /** The ring over it while it uploads, read with how far it has got. */
  uploadProgress: "Uploaded",
  /** Send, greyed while a photo or a file is still on its way up. */
  stillUploading: "Still uploading",
  /**
   * The error toast, and Send's reason, while photos or files that didn't
   * upload wait in the box with their retry marks (#8179, #8544).
   */
  photosFailed: (count: number) =>
    count === 1 ? "A photo didn't upload" : `${count} photos didn't upload`,
  /** An edit that didn't save, and a forward that didn't go (#8544). */
  editFailed: "Couldn't save your edit",
  /** A message or a GIF the app couldn't hand to its outbox. */
  sendFailed: "Your message didn't send.",
  gifFailed: "Your GIF didn't send.",
  forwardFailed: "Couldn't forward",
  /** The same, on web, where a document can wait beside the photos. */
  filesFailed: (count: number) =>
    count === 1 ? "A file didn't upload" : `${count} files didn't upload`,
  /** Over the conversation while files are held above it. */
  dropHere: "Drop to add to the message",
  uploadFailed: (name: string) => `${name} didn't upload`,
  /** Beside one that was refused, in the same toast (#8544). */
  moreFailed: (count: number) =>
    count === 1 ? "Another didn't upload" : `${count} more didn't upload`,
  tooLarge: (limit: string) => `Photos and files can be up to ${limit}`,
  videoTooLarge: (limit: string) => `Videos can be up to ${limit}`,
  videoUnplayable: "This browser can't play this video, so it can't be sent",
  videoUnprepared:
    "Frapp couldn't remove where this video was filmed, so it wasn't sent",
  wrongType: "Chat takes photos, videos, PDFs, Office files, text and CSV",
  /** More picked than a message holds: the first ones are kept. */
  tooMany: (limit: number) => `A message holds up to ${limit} photos and files`,
  /**
   * The list `@` opens over the field (R6Composer, #6450 step 3d): people
   * first, then roles with how many each reaches.
   */
  mentionList: "People and roles to mention",
  /**
   * The list `+` opens over the field (R6Composer, "Linking an event, task
   * or document"; #6450 step 3e, #6843): what already exists, to link,
   * naming only the kinds the chapter has on: "Events, tasks and documents
   * to link", "Tasks to link".
   */
  linkList: (kinds: readonly ("event" | "task" | "document")[]) => {
    const names = (["event", "task", "document"] as const)
      .filter((kind) => kinds.includes(kind))
      .map((kind) => `${kind}s`);
    const listed =
      names.length > 1
        ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
        : (names[0] ?? "records");
    return `${listed.charAt(0).toUpperCase()}${listed.slice(1)} to link`;
  },
} as const;

/**
 * The GIF picker (#4631, R6Composer): search over trending GIFs, and the
 * member's favorites. The field names the provider, the attribution its
 * terms ask for.
 */
export const GIF_PICKER_WORDS = {
  label: "GIFs",
  search: "Search",
  favorites: "Favorites",
  field: (provider: string) => `Search ${provider || "GIFs"}`,
  send: (title: string) => (title ? `Send GIF: ${title}` : "Send GIF"),
  star: "Add to favorites",
  unstar: "Remove from favorites",
  starFailed: "Couldn't add it to your favorites",
  unstarFailed: "Couldn't take it off your favorites",
  noMatch: (query: string) => `No GIFs match "${query}"`,
  noFavorites: "No favorites yet. Star a GIF to keep it here.",
  failed: "GIFs didn't load",
  favoritesFailed: "Your favorites didn't load",
  moreFailed: "More didn't load",
} as const;

/**
 * The plus's form rows (R6Composer, #6450 step 3c): each opens a
 * form beside the conversation, a borderless title over property rows, with
 * its one main button in the header naming the thing.
 * The menu's rows themselves are `plusMenuModel`'s labels.
 */
export const CREATE_CARD_WORDS = {
  pollTitle: "New poll",
  createPoll: "Create poll",
  /** The borderless title line of each form. */
  question: "Ask a question",
  /** The property rows. */
  options: "Options",
  option: (n: number) => `Option ${n}`,
  addOption: "Add an option",
  removeOption: (n: number) => `Remove option ${n}`,
  closes: "Closes",
  multiple: "More than one answer",
  /** Main, greyed until the form is ready, says why. */
  needsQuestion: "Ask a question first",
  needsOptions: "Add two options first",
  /** Beside a plus row whose form holds a kept draft. */
  draft: "Draft",
  postFailed: "That didn't post.",
  /** The answer was lost, so it may or may not have been made. */
  eventUnconfirmed:
    "Couldn't confirm the event was created. Check the calendar before you create it again.",
  taskUnconfirmed:
    "Couldn't confirm the task was created. Check the task board before you create it again.",
} as const;

/** The Messages page (R6DMs): direct conversations, newest first. */
export const MESSAGES_PAGE_WORDS = {
  title: "Messages",
  search: "Search people and conversations",
  noMatch: "No conversations match.",
  loading: "Loading your conversations",
  failed: "Your conversations didn't load",
  /** The phone's two views of the list (#9142). */
  everyone: "Everyone",
  unread: "Unread",
  noneUnread: "Nothing unread.",
  /** With no conversation chosen, beside the list. */
  pick: "Pick a conversation.",
} as const;

/**
 * A new message (R15Messages, "A new message"), from the pencil in Messages'
 * header: who it is to, then the message, in the conversation's place. One
 * name starts a direct conversation and several start a group. Its title
 * (`NEW_MESSAGE_TITLE`) and the lines for a roster or a block list that
 * didn't load are the search's own, in `@repo/hooks/dm-search`; the rest are
 * here.
 */
export const NEW_MESSAGE_WORDS = {
  /** Before the people picked, in the field. */
  to: "To",
  /** The field's name for a screen reader, and its words while it is empty. */
  toPlaceholder: "Type a name",
  /** A picked person's X: "Remove Sam Whitlock". */
  remove: (name: string) => `Remove ${name}`,
  /** Over a conversation that already holds these people. */
  haveAlready: "A conversation you already have",
  people: "People",
  loading: "Loading your chapter's members",
  /**
   * In place of the people once the field holds a full group. `inChapter` for
   * someone whose group holds more with people of other chapters in it.
   */
  full: (max: number, inChapter = false) =>
    `A group ${inChapter ? "in your chapter " : ""}holds up to ${max} people, you included.`,
  /** The message box with nobody picked yet, and why Send does nothing. */
  placeholder: "Write a message",
  needsSomeone: "Add someone first",
  /** Starting a conversation needs the connection: nothing waits offline. */
  offline:
    "You're offline. You can start a conversation once you're back online.",
  startFailed: "Couldn't start the conversation.",
  /** Web's pencil while a message started earlier is still kept. */
  draftKept: "New message, draft kept",
  /** The same on the phone, whose button says it in words. */
  keepWriting: "Keep writing",
  /** For a screen reader, as the list under the field changes. */
  resultCount: (count: number) =>
    count === 1 ? "1 result" : `${count} results`,
} as const;

/**
 * New message's words when the conversation they started couldn't queue
 * them (the outbox refused: storage full or unavailable), saying where they
 * are now (#7064). Either way they are still under New message's pencil.
 */
export const FIRST_MESSAGE_WORDS = {
  /** Put in the conversation's empty composer too. */
  inComposer: "Couldn't queue that message. It's in the box below.",
  /** The composer held words already: still New message's kept draft. */
  inNewMessage: "Couldn't queue that message. It's still in New message.",
} as const;

/**
 * A direct conversation's own three dots (R15Messages, "A group
 * conversation"; R6DMs draws them on a one-to-one): its people, its pinned
 * messages, how it notifies you and whether it is pinned to the top of your
 * list, then the way out. A group is left; a one-to-one is hidden from your
 * own list, in the words `@repo/hooks/hide-conversation` holds.
 */
export const CONVERSATION_MENU_WORDS = {
  /** Under a group's name in its header: "4 people", you included. */
  peopleCount: (count: number) =>
    count === 1 ? "1 person" : `${count} people`,
  /** The three dots' own name: a group's title is too long to say again. */
  more: "More for this conversation",
  people: "People",
  pinnedMessages: "Pinned messages",
  /** Your own list of conversations, not the messages pinned in this one. */
  pinToTop: "Pin to the top of your list",
  unpinFromTop: "Unpin from the top of your list",
  leave: "Leave",
  leaveTitle: "Leave this conversation?",
  leaveLine: "Nobody can add you back.",
  leaveFailed: "Couldn't leave the conversation.",
  /** Opening a hidden conversation again brings it back to the list. */
  reopenFailed: "Couldn't open the conversation.",
  /**
   * A group's first row (R15Messages, "A group conversation"; #7220), as
   * iMessage's and WhatsApp's group info open with the group's name. Any
   * member may; the dialog says everyone sees it.
   */
  name: "Name the conversation",
  nameTitle: "Name the conversation",
  nameField: "Name",
  namePlaceholder: "Add a name",
  /** Saving after a refusal or with nothing changed stays the same word. */
  nameSave: "Save",
  /** Clears it: the conversation goes back to being named for its people. */
  nameRemove: "Remove name",
  /** Why Save is greyed: nothing new typed yet. */
  nameNeeded: "New name needed",
  /** Over 100 characters, under the field. */
  nameTooLong: "Use 100 characters or fewer.",
  /** A name the server keeps for itself (`group-dm-` and digits). */
  nameReserved: "That name can't be used. Try another.",
  /** Everyone else left, so the conversation is frozen. */
  nameArchived:
    "Everyone else has left, so this conversation can't be renamed.",
  /** The viewer left it on another device since opening it. */
  nameLeft: "You're no longer in this conversation, so you can't rename it.",
  nameFailed: "Couldn't rename the conversation.",
} as const;

/**
 * A channel's Links, its sign-up links (#5779), opened from its details
 * (#7590 part 5).
 */
export const LINKS_PANE_WORDS = {
  links: "Links",
  linksLoading: "Loading the links",
  linksFailed: "Couldn't load links. Try again in a moment.",
  markDone: "Mark done",
  done: "Done",
} as const;

/**
 * The one pane beside a conversation (R6Chat, R6Thread): who is in the
 * channel, or a thread. It closes with its X, and in a narrow window it
 * takes the conversation's place with a back arrow (R15Shell).
 */
export const SIDE_PANE_WORDS = {
  /** The header's button, and the pane's title (R6Chat). */
  members: "Members",
  searchMembers: (count: number) =>
    count === 1 ? "Search 1 member" : `Search ${count} members`,
  noMemberMatch: "No one matches.",
  membersLoading: "Loading the members",
  membersFailed: "The members didn't load",
  /** The thread's title, with its conversation under it (R6Thread). */
  thread: "Thread",
  /** Over a thread on the phone, where it is a page of its own. */
  threadIn: (channel: string) => `Thread in #${channel}`,
  /** In a direct conversation, which has people and no #. */
  threadWith: (who: string) => `Thread with ${who}`,
  threadPlaceholder: "Reply in the thread",
  threadLoading: "Loading the thread",
  threadFailed: "The thread didn't load",
  earlierReplies: "Load earlier replies",
  earlierFailed: "Earlier replies didn't load.",
  /** The thread's "...": whether its replies notify you. */
  follow: "Follow the thread",
  unfollow: "Stop following the thread",
  followFailed: "Couldn't change the thread.",
  /** A reply that didn't send, with its reason after (today's thread). */
  replyNotSent: "Your reply didn't send.",
  /** Thread replies have no outbox, so the box waits for the connection. */
  offline: "You're offline. You can reply once you're back online.",

  /**
   * Search inside a conversation (R15Messages): the header's symbol and the
   * pane's title. It starts inside this conversation; taking the chip off
   * searches every conversation the member can read.
   */
  search: "Search",
  searchPlaceholder: "Search messages",
  /** The scope chip: "in # Brothers", or for a direct one "in this conversation". */
  searchIn: (name: string, direct: boolean) =>
    direct ? "in this conversation" : `in # ${name}`,
  /** The two filters, and what each says with nothing picked. */
  from: "From",
  fromAnyone: "Anyone",
  fromPicked: (name: string) => `From ${name}`,
  date: "Date",
  /** Under "Pick dates": the first and last day of the range. */
  dateFrom: "First day",
  dateTo: "Last day",
  pickDates: "Pick dates",
  resultCount: (count: number) =>
    count === 1 ? "1 message" : `${count} messages`,
  /** Before anything can be searched: what would start one. */
  searchHint: (letters: number) =>
    `Type ${letters} letters or more, or pick From or Date.`,
  searching: "Searching",
  searchFailed: "The search didn't finish",
  noResults: "No messages match.",
  /** The search stopped before it looked everywhere: not "nothing found". */
  searchTimedOut: "The search took too long and stopped. Try other words.",
  searchPartial: "The search stopped early. Some messages may be missing.",
  /** On a result from another conversation: "in # Cabinet". */
  resultIn: (name: string, direct: boolean) =>
    direct ? `with ${name}` : `in # ${name}`,

  /** The pinned list (R15Messages): the header's symbol and the pane's title. */
  pinned: "Pinned",
  pinnedLoading: "Loading the pinned messages",
  pinnedFailed: "The pinned messages didn't load",
  goToMessage: "Go to the message",
  /** What a pin's "..." is for, for a screen reader. */
  pinOf: (name: string) => `${name}'s pinned message`,
  /** A member's arrow on one pin (#7899): each pin's names it apart. */
  goToPinOf: (name: string) => `Go to ${name}'s pinned message`,
  /** The word on hover over that button: the row already names whose. */
  goToPin: "Go to message",
  /** Under a pin: "Pinned November 22". */
  pinnedOn: (day: string) => `Pinned ${day}`,
  /** Under a pin whose pinner is known (#7220): "Pinned by Jordan · November 22". */
  pinnedByOn: (name: string, day: string) => `Pinned by ${name} · ${day}`,
  pinsHidden: (count: number) =>
    count === 1
      ? "1 pinned message from a member you blocked is hidden."
      : `${count} pinned messages from members you blocked are hidden.`,
  unpinFailed: "Couldn't unpin the message.",
  /** The pinned list's toast after Unpin, which offers Undo. */
  unpinned: "Unpinned",
  /** Unpin's Undo, once it lands (pressed, or Ctrl+Z on another screen). */
  repinned: "Pinned again",
  /** Its Undo, when the pin couldn't go back. */
  repinFailed: "Couldn't pin the message again.",

  /**
   * A channel's details (R15Messages), from the three dots in its header:
   * yours first, then the channel's.
   */
  details: "Details",
  /** The three dots, named for their channel: "Details of # Brothers". */
  detailsOf: (title: string) => `Details of ${title}`,
  notifications: "Notifications",
  notificationsFailed: "Couldn't change the notifications.",
  pinToTop: "Pinned to the top of your list",
  pinToTopFailed: "Couldn't change your list.",
  category: "Category",
  noCategory: "None",
  /** After the first faces under Members: "and 41 more". */
  andMore: (count: number) => `and ${count} more`,
  seeAll: "See all",
} as const;

/**
 * The words of the cards the new look took over from today's chat (#7590):
 * sign-ups, Find a time, forms, points, hours, role pickers, rush and
 * announcements, for web and the phone alike. Each is today's card's own
 * wording, carried over, except where a line says it is new.
 */
export const MORE_CARD_WORDS = {
  /** Each card's type line. */
  form: "Form",
  points: "Points",
  hours: "Service hours",
  rolePicker: "Role picker",
  announcement: "Announcement",
  /**
   * New: a form's line once the viewer's answers are in. Today's card says
   * it only on its button; the new card says it here too, over its button
   * (Edit your answers, or View your answers once closed), which opens the
   * form (#7590 part 3b).
   */
  formAnswered: "You answered",
  /** A slot button's name: "Sign up: Friday 6 PM". */
  slotSpoken: (action: string, slot: string) => `${action}: ${slot}`,
  /** A headcount's note on the viewer's own answer. */
  addNote: "Add a note",
  editNote: "Edit your note",
  notePlaceholder: "Running late, bringing a friend…",
  noteLabel: "Note on your answer",
  saveNote: "Save",
  cancel: "Cancel",
  /** A sign-up's list, shared as a spreadsheet by its organizer. */
  exportList: "Export",
  exporting: "Exporting…",
  exportHint: "Shares who signed up as a spreadsheet file.",
  exportTitle: "Export sign-ups",
  exportFailed: "Couldn't export.",
  /** A sign-up holder the roster can't name. */
  aMember: "A member",
  /** The service-hours sentence: "Maya logged 2h on Dec 3, 2026". */
  logged: "logged",
  on: "on",
  /** A role picker's rows. */
  join: "Join",
  leave: "Leave",
  joinRole: (name: string) => `Join ${name}`,
  leaveRole: (name: string) => `Leave ${name}`,
  joinFailed: (name: string) => `Couldn't join ${name}.`,
  leaveFailed: (name: string) => `Couldn't leave ${name}.`,
  rolesLoading: "Loading roles…",
  rolesFailed: "Couldn't load these roles.",
  rolesGone: "These roles are gone.",
  /** A rush card's link to the prospect's own page, where the bid is marked. */
  openProspect: "Open prospect",
  /** Who added a rush card's candidate. */
  addedBy: (name: string) => `Added by ${name}`,
} as const;
