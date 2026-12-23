/**
 * What's new, in members' words: the one list behind mobile Settings → What's
 * new, web's account menu → What's new, the public changelog at
 * frapp.live/changelog (`apps/landing/app/changelog/page.tsx`), and the block
 * Paul pastes to beta testers (`npm run release-notes`).
 *
 * The changelog is public and indexed, so every line is read by people who
 * have never opened the app. The writing rules below are the whole set for an
 * entry, there and everywhere else; the landing page's own rules bind its page
 * copy, not these lines (spec/ui/landing/README.md § Marketing copy rules).
 *
 * Newest first. Each entry is one batch of changes, dated the day its lines
 * joined this list; members get them with the next release (a store build or
 * an over-the-air update; members never see which), which carries every line
 * merged before it.
 *
 * A PR that changes what members see doesn't edit this list: it leaves its
 * line in its own file in `packages/validation/release-notes/` (that folder's
 * README owns how the lines get here), so parallel PRs never conflict on this
 * file. Rewording or removing a line already here is a direct edit, as before.
 *
 * Where a line goes: `changes` holds what reads the same on the web and on
 * the phone, `web` what is only on the web dashboard, and `phone` what is only
 * in the phone app (iPhone and Android alike; say "On Android" inside the line
 * when it is one of them). Every surface lists `changes` first, then a Web
 * and a Mobile subheading over the other two ({@link releaseNoteGroups}), so
 * a line under `web` or `phone` doesn't say "on the web" or "on your phone".
 * Entries before 2026-11-12 keep everything in `changes`, with the place
 * written into the line, and show no subheadings.
 *
 * How to write a line: say what a member can now do or will notice, the way
 * you'd tell a friend. No feature codes, issue numbers, version strings,
 * screen ids, emojis, or em dashes ({@link releaseNoteLineProblem} checks
 * what a machine can). A bit vague is fine; wrong is not, so only list what
 * is merged. One short sentence a line, about 100 characters or fewer, naming
 * the part of the app it touches early: each line is its own card in What's
 * new, led by that area's glyph (`release-note-areas.ts`; the release-notes
 * README lists the words, #5571). An entry written by hand takes five to
 * eight lines and a title naming the batch; one the fold starts holds
 * whatever was waiting, under a plain title anyone may reword.
 *
 * Mobile and the web dashboard open the newest entry by themselves once after
 * an update ({@link decideWhatsNew}; `apps/mobile/lib/whats-new.ts`,
 * `apps/web/lib/whats-new.ts`), and a phone or browser remembers how many
 * lines it showed ({@link releaseNoteVersion}). Dates are unique, so **a second release
 * on the same day appends lines to that day's entry, even past eight, and
 * never trims or merges the ones already there**: they show it again only
 * when it has more lines than they saw. Rewording a line is fine but isn't
 * news, so it shows nothing. Deploy production warns when a release ships with
 * neither a new entry nor new lines, or when the day's entry got shorter
 * (`scripts/ci/release-notes-freshness.mjs`, which reads this file as text at
 * the deployed commit, as does the Dev log's update post, so keep `date:`, `changes: [...]`, `web: [...]` and
 * `phone: [...]` literal, one string per line). A line's count is across all
 * three lists ({@link releaseNoteLineCount}), so moving a line between them
 * is a reword, not news.
 */
export type ReleaseNote = {
  /** The day its lines joined this list, as `YYYY-MM-DD`. */
  readonly date: string;
  /** One short line that names the batch. */
  readonly title: string;
  /** Lines true on the web and on the phone alike. */
  readonly changes: readonly string[];
  /** Lines only on the web dashboard. */
  readonly web?: readonly string[];
  /** Lines only in the phone app. */
  readonly phone?: readonly string[];
};

/** Where a line applies: both surfaces, or only one. */
export type ReleaseNotePlace = "everywhere" | "web" | "phone";

/**
 * Where each place's lines live in an entry (`key`) and the subheading they
 * show under (`label`), in the order every surface lists them. Lines true on
 * both come first with no subheading; Web and Mobile follow (Paul,
 * 2026-11-12: "just 2 subheadings"). The fold script and the deploy check
 * read the keys from here.
 */
export const RELEASE_NOTE_PLACES: readonly {
  readonly place: ReleaseNotePlace;
  readonly key: "changes" | "web" | "phone";
  readonly label: string | null;
}[] = Object.freeze([
  { place: "everywhere", key: "changes", label: null },
  { place: "web", key: "web", label: "Web" },
  { place: "phone", key: "phone", label: "Mobile" },
]);

export interface ReleaseNoteGroup {
  readonly place: ReleaseNotePlace;
  /** The subheading, or `null` for the lines true on both. */
  readonly label: string | null;
  readonly lines: readonly string[];
}

/**
 * An entry's lines by place, in {@link RELEASE_NOTE_PLACES} order, leaving
 * out empty places: the one grouping behind the web dialog and page, the
 * phone's sheet and screen, the public changelog, the dev log post and the
 * pasted text. The lines true on both have no subheading; Web and Mobile
 * do. An entry from before the split is one group with no subheading.
 * `only` keeps just those places (the store text skips web-only lines).
 */
export function releaseNoteGroups(
  note: ReleaseNote,
  only?: readonly ReleaseNotePlace[],
): ReleaseNoteGroup[] {
  return RELEASE_NOTE_PLACES.filter(
    ({ place }) => !only || only.includes(place),
  )
    .map(({ place, key, label }) => ({ place, label, lines: note[key] ?? [] }))
    .filter((group) => group.lines.length > 0);
}

/** Every line of an entry, whatever its place. */
export function releaseNoteLineCount(note: ReleaseNote): number {
  return RELEASE_NOTE_PLACES.reduce(
    (sum, { key }) => sum + (note[key]?.length ?? 0),
    0,
  );
}

export const RELEASE_NOTES: readonly ReleaseNote[] = Object.freeze([
  {
    date: "2026-12-22",
    title: "New in this update",
    changes: [
      "A task due today no longer counts as overdue in the evening in Ask or on meeting minutes.",
      "Making an invite link now copies it too, and the button tells you it copied.",
      "Photos added to a chat message in quick succession now finish uploading instead of failing.",
      "Frapp Intelligence answers sooner in chapters with a lot of documents.",
      "A council's Chapters is a shorter list, and a suspended chapter stands out in it.",
      "In chat, a GIF you pick now waits in the message box the way a photo does.",
      "Channels stay connected when you leave one and come back to it.",
      "Direct messages no longer get event or task suggestions.",
      "Officers can add people to a task that already went out to a group.",
      "Links in Frapp Intelligence answers open by name, and a Drive file goes straight into Documents.",
      "A new house on sign-in, invites and bids: its windows light up as more of your chapter is home.",
      "Chat message times show the day before today, and keep their minutes on the hour.",
      "Chat names someone who just joined above their first message, instead of showing a code.",
      "Rush now flags a possible duplicate, so you can compare a sign-up with someone already added and merge them.",
      "You can ask Frapp Intelligence how to do something in Frapp.",
      "Photos in chat, albums and tasks have Copy Image, so you can paste one into another app.",
      "Editing a task you gave to several people now changes it for all of them.",
      "Rush posts one channel card a day with everyone who signed up, and you can claim them right there.",
      "Your channel list now opens with the event that's on and what needs you: due tasks, polls, sign-ups and reminders.",
      "Calendar and other pages are how you left them when you come back.",
      "New chapters get a setup list over their channels, with a line for roles and a count of what's done.",
      "Your channel list sums up what you missed, and each line opens its message.",
      "Events now take files, photos and links, added right on the event's page.",
      "Minutes you start without a meeting can be linked to one later, then posted.",
      "When a message, a photo or any other change doesn't go through, one notice says what failed and why.",
      "Settings shows which version of Frapp you have.",
      "Chat and the Calendar open right away with what you saw last time, then catch up.",
      "Minutes notes keep an uploaded transcript when you type more after it.",
      "Messages sit right above the message box, so more of a chat fits on screen.",
      "Chat no longer imports a Discord server. Messages your chapter already imported stay.",
      "Events and tasks open right away when you tap them, on the web and your phone.",
      "A chat you read earlier opens on its messages right away on the web, even hours later.",
      "A new council is checked by the Frapp team, and its officers see when it's approved.",
      "Joining from an invite no longer gets stuck partway through signing in.",
      "Chat, Calendar, Directory and event pages hold still while they load, so nothing jumps under your tap.",
      "The message you're replying to or editing now shows inside the message box.",
      "Picking Reply or Edit on a message now puts you in the message box, ready to type.",
      "Study hours are now Calendar sessions where the host marks who came, a timer for studying alone, and a private list of who owes hours.",
    ],
    web: [
      "Closing an event, task or file you opened from a chat takes you back to that chat.",
      "Chat, Calendar and every other page show their layout right away instead of a blank window while they load.",
      "Chat messages have room as you write in a narrow window or a thread, and no line is cut off when you resize.",
      "Messages no longer show through the Jump to latest button in chat.",
    ],
    phone: [
      "Photos waiting to send stay inside the chat message box as you scroll them.",
      "Signing in from a bid or invite link on the phone keeps you on that bid or invite.",
      "The chat message box stays above the keyboard and goes back to one line after you send.",
      "If notifications are off, Chat shows a card to turn them on.",
      "Tap an open file's name to see where it is and who can see it.",
      "Search lists the channels you opened recently again.",
      "Photos you pick in a chat message send again.",
      "Photos waiting in a chat message stay there, still uploading, when you look at another chat and come back.",
      "The blur at the top of a chat now fades out gradually.",
      "A thread with a long title no longer covers the back button.",
      "Fixed ways the app could sign out by itself, like when it updated or closed at the wrong moment.",
    ],
  },
  {
    date: "2026-12-21",
    title: "New in this update",
    changes: [
      "A council's chapter list now shows each chapter's own short name or Greek letters.",
      "In chat, the @ list stays open past a space, so typing a name like \"New members\" in full still lets you pick it.",
    ],
    web: [
      "Click a day in the calendar's Month to see just that day beside it.",
    ],
    phone: [
      "Council officers can accept, invite, suspend and remove member chapters on the phone.",
      "Dictated words in a chat message or Ask go in where your cursor is.",
    ],
  },
  {
    date: "2026-12-20",
    title: "New in this update",
    changes: [
      "Ask can answer from a short line, like a door code.",
      "A channel's Who can see can name people as well as roles, so New channel no longer has a Private switch.",
    ],
    web: [
      "Chat on web and the desktop app sends videos up to 100 MB.",
    ],
  },
  {
    date: "2026-12-19",
    title: "New in this update",
    changes: [
      "Attach a chat, an event or a task to a question for Frapp Intelligence with the plus in its field.",
      "Settings shows a face beside each of your blocked members.",
      "Settings search finds pages by name and words like dark or invite, and every row has its symbol.",
      "Thread replies can carry photos, and files on the web.",
      "Attach photos to a question for Frapp Intelligence, and find them again in its History.",
      "Search results now open the exact message, event, channel, or document you picked.",
      "Chat, Calendar and Messages now count your pings, tasks due today and new conversations.",
      "On the phone, a mention you pick shows in your message box in its colour, and the @ list no longer pushes the box under the keyboard.",
      "Timed out in chat? Your message box now shows how much time is left, and timeouts no longer carry a reason.",
      "Notifications for events, tasks and messages now open the item itself instead of the whole tab.",
      "In chat on the web, a mention you pick shows in your message box in its colour, and editing a message keeps its mentions.",
    ],
    web: [
      "Chat videos play again: press one to open it full screen, where it plays with its controls.",
    ],
    phone: [
      "Chat photos: drag one down to close it, pinch or double-tap to zoom, and share or reply from under it.",
      "On the phone, pull down on any tab or list to load it again.",
      "On iPhone, what you type sits in the middle of every text box, not a little low.",
      "Ask Frapp Intelligence out loud: tap the mic beside Send, and Frapp tidies what you said.",
      "Settings keeps its title over its search, and on iPhone a Cancel sits beside the field.",
      "Sheets you fill in now have a Cancel at the top right.",
      "Photos you pick for a chat message show in the box right away, and the keyboard comes up for your words.",
      "Chat channels you opened recently now open with their messages even when the network is slow to come back.",
    ],
  },
  {
    date: "2026-12-18",
    title: "New in this update",
    changes: [
      "Setting up your profile when you join shows your photo full size, with your name and class on it.",
      "Sign in is redrawn: Apple and Google logos, no scrolling, and the keyboard never hides your email.",
      "The chapter AI switch for tasks is now called More time on tasks, since that's all it covers.",
      "Events that leave some people out can now be sent in chat; anyone not invited sees a private event.",
      "In chat, who is typing now shows their face and moving dots under the last message.",
    ],
    web: [
      "Backwork's Clean up list now shows named courses, so you can rename a course or delete its name.",
      "The desktop app keeps its notification count and alerts current while it's closed to the tray or Dock.",
      "Chat photos open full screen: click off one to close it, click it to zoom, and reply from its ⋯ menu.",
    ],
    phone: [
      "Sheets and menus now lift off the screen, and every sheet closes with a round X.",
      "Send later's times now open right beside Send, adding a note-taker opens under its link, and long role lists can be searched.",
    ],
  },
  {
    date: "2026-12-17",
    title: "New in this update",
    changes: [
      "A task's page now says how many times it was reminded.",
      "Tasks can go to a role or a tier: the Who finder now lists them above people.",
      "Frapp has a new look on the web, the desktop app and your phone, for everyone.",
      "Tasks and activity now live in Calendar, and minutes open from their meeting.",
      "Picking people for a task or event now shows their photos, role colours and titles.",
      "Suggested tasks from minutes can now be made into an event, with a Task / Event switch on each card.",
      "A name in chat now opens a profile card right beside it, with their roles shown in their colors.",
      "Photos waiting to send in chat now sit inside the message box, grey with a ring until they finish uploading.",
      "The Directory now has separate lists for actives, new members and everyone else, sorted A to Z by last name.",
      "Replies in chat show a line to the message they answer, with its author's face; tap it to jump there.",
      "A member's profile is now one short card, from the directory or a name in chat.",
      "Your profile now has your real first and last name, set once at setup; officers can fix it after.",
      "Threads now sit under their channel or group chat, and the Threads and Saved lists are gone.",
      "A poll, task, event or GIF from chat's plus now waits in the box until Send, so a message can go with it.",
      "Members can pick a nickname for your chapter, shown in chat and on their card; officers can turn it off.",
    ],
    web: [
      "On a narrow window, the Directory's search keeps its own line, with sort and Filter under it.",
      "The directory, recruitment and photos are under More in the sidebar.",
    ],
    phone: [
      "The You tab is now Profile, with your points, service hours and study hours on it.",
      "Opening a chat with a few new messages now starts at the newest one, not with it hidden under the message box.",
      "Chat now blurs messages that scroll under the message box, as it does under the header.",
      "Sheets now line up the same way everywhere, with their Save at the bottom and no Cancel; swipe down to close.",
      "On a member's profile card, tap their number to call, text or copy it.",
      "New minutes, Invite and Upload on the + now open their own screens instead of a placeholder.",
    ],
  },
  {
    date: "2026-12-16",
    title: "New in this update",
    changes: [
      "Invite, code and bid emails have a new look, and a bid email shows a picture of your chapter's house.",
      "With no chapter yet, you see your school's chapters already on Frapp, so you can ask for an invite.",
      "Minutes in Resources show their In short line, and minutes with no event open on their own page.",
      "Tasks in Calendar lists last year's events and tasks under This time last year.",
      "A role page now lists the channels that role can see, and adds or removes them in place.",
      "Settings pages you can only read now show each value with \"View only\", like study zones and birthday posts.",
      "In a channel, an @Frapp answer now stays in view above the composer instead of landing under Jump to latest.",
      "A category's chat settings now name every channel that moves with it, with a count for ones you can't see.",
      "Settings now lists the devices you're signed in on, so you can sign out a lost phone from any other.",
      "Sign in on a new phone or browser and Frapp welcomes you back to your chapter, with what came with you.",
      "Start minutes now offers Upload a meeting transcript, so a call's exported transcript drafts the minutes.",
      "Whoever makes an event can now edit or delete it, even without officer permissions.",
      "Change an event's name, time, place and details right where you read them on the web.",
      "Meeting minutes on the phone stop offering Record again while your recording is being drafted.",
    ],
    phone: [
      "On Android, linking Discord in Settings now brings you back to Linked apps.",
    ],
  },
  {
    date: "2026-12-15",
    title: "New in this update",
    changes: [
      "In the new look, ticking a task done offers Undo, and Done keeps your last week of tasks.",
      "A meeting's agenda and New business sit in their own Agenda tab beside Summary, Notes, Tasks and People.",
      "Attendance is marked right in a meeting's People tab: Take attendance opens it there instead of a separate screen.",
      "While a meeting is on, its page shows Now beside the time and who is here at the top, and minutes that aren't posted yet are flagged in yellow.",
      "On Calendar's Schedule, an event that is on now is outlined in green, and one starting within the hour gets an outline too.",
      "Officers can start a meeting early with Start now, in the two hours before it. The calendar keeps its time.",
      "Draft minutes show how many tasks still need someone, in yellow on the Tasks tab.",
      "In the new look, right-click a task, or press and hold it on your phone, to act on it from its menu.",
      "In the new look, nudge someone about an unfinished task, or everyone with an overdue task at once.",
      "In a chat, the message box now follows the keyboard down as you scroll, and a channel opens on its chat background.",
      "On the phone, channels open right away again instead of sitting on the loading screen.",
      "Task notifications now say they are about a task: \"Task due in 1 hour\", \"New task from …\".",
      "Take attendance steps aside on an event once everyone invited has been marked.",
      "A meeting being recorded shows a red Recording mark on its page for everyone there.",
      "Assign an action item or make it a task right from the minutes' Tasks tab.",
    ],
    web: [
      "In the new look, Ctrl+Z, or Cmd+Z on a Mac, takes back the last change that offered Undo.",
      "Meeting minutes start from one Start minutes button by the meeting's title that asks Write by hand or Upload a recording.",
      "In the new look, a task opens beside your Calendar list instead of filling the page.",
    ],
    phone: [
      "Meeting recording stays on the meeting's page, in the top bar, with Pause, then Resume and Save.",
      "Meeting minutes start from one Start minutes button that asks Record or Write by hand.",
      "In the new look, being offline, recording a meeting or having an update ready shows as one small symbol beside the menu, so a chat's title stays clear.",
      "A meeting recording that can't open the microphone now says so, and Record works again right away.",
      "Tapping a notification now opens the new screens for events, tasks, minutes and reports too.",
      "Notes you add while recording a meeting now stay on the list and no longer replace each other.",
      "Recording a meeting: the note box grows as you type and saves with its arrow.",
      "Recording a meeting sits in a small bar at the bottom of its page and starts as soon as you tap Record.",
      "Confirmations such as Deleted, with their Undo, now come down from the top of the screen.",
      "Ending a meeting recording now gives you five seconds to Undo, and a paused recording tells you.",
    ],
  },
  {
    date: "2026-12-14",
    title: "New in this update",
    changes: [
      "A channel's ⋯ now holds its details, notifications, pinned messages and more, the same everywhere.",
      "Every event now has a menu to duplicate it, copy its link or delete it, from its page or Calendar.",
      "Minutes reach only the members their folder lets in, and new folders start open to Actives only.",
      "Roles can now be given and taken from a member's profile, and your profile shows your own details.",
      "In the new look, a task's menu has Duplicate and Copy link, and New task can add steps or go up for grabs.",
      "In the new look, service hours waiting for approval have their own list, with Approve and Reject.",
      "In the new look, the minutes' menu has Edit details, Copy link, Transcript and Delete.",
      "Chat on the phone in the new look has a round back button, the channel's name in its own glass pill, and a blur under the top.",
      "Minutes show who can read them and where they'll be filed before you post, and a new folder asks who sees it.",
      "Hover labels in the new look are short dark tags that name the thing, and no longer look like buttons.",
      "Icons now match on the phone and the web, so every action looks the same wherever you open Frapp.",
      "Your profile is simpler: a big photo, your status in one line, and everything about you on one card.",
      "An event's attachments now show on its page in the new look.",
      "Buttons and fields are round everywhere, and Appearance settings now set density instead of corner shape.",
      "A task's steps now show on its page in the new look, ready to tick off.",
      "Chat in the new look shows Unread above and below, the day as you scroll, and hints on your messages.",
      "Documents shows your starred files and folders right under Pinned.",
      "A past meeting opens straight to its minutes; Edit attendance is in the meeting's ⋯ menu.",
      "Removing a step from a task can be undone right after.",
      "Minutes use plain names: Assigned, Suggested tasks and Draft.",
      "Frapp Intelligence now says when a Discord message is hidden because its author hasn't linked Discord.",
    ],
    web: [
      "Drag a channel in Chat's list to arrange it, if you manage channels.",
      "In the new look, the points ledger exports to CSV.",
      "Right-click an event in the calendar's Month view for its menu in the new look.",
      "Chat in the new look runs slash commands again: type / in a channel to see them.",
    ],
    phone: [
      "A meeting recording keeps uploading with your screen locked, and picks up by itself when you open Frapp again.",
      "Chat's message box puts the plus back on the left, and dictation shows your voice as you talk.",
      "Questions like \"Delete this?\" now open in Frapp's own dialog instead of the system alert.",
      "The meeting recording screen shows progress as a ring with each step, and its buttons sit together at the bottom.",
      "Chat in the new look has Threads, Saved, While you were away, Up next and each channel's Links.",
      "New event from a conversation offers Find a time again, in the new look.",
      "Long lists in sheets scroll, and closing a form you changed asks before your typing is lost.",
      "Task and event pickers open right under the row you tapped, and a suggested task's Who chip edits just who.",
    ],
  },
  {
    date: "2026-12-13",
    title: "New in this update",
    changes: [
      "Channels have their own menu: right-click or press and hold one to mute it for a while, see its details or, for officers, edit it right there.",
      "Starting a chapter that's already on Frapp now asks you to join it with a brother's invite instead.",
      "A prospect who says yes to a bid gets their seat right away, with no second invite email.",
    ],
    web: [
      "Chat messages can carry a video up to 3 minutes, and it plays right in the thread when you tap it.",
    ],
    phone: [
      "Chat in the new look has a glass header and message box, and your messages scroll under both.",
    ],
  },
  {
    date: "2026-12-12",
    title: "New in this update",
    changes: [
      "On Windows, closing the desktop app now tucks it into the tray by the clock, and a switch keeps it on the taskbar.",
    ],
  },
  {
    date: "2026-12-11",
    title: "New in this update",
    changes: [
      "Directory, Rush and Backwork upload in the new look now use the whole window with a member or file open.",
      "Titles under names in the directory and chat now show an office only, never a tag role like \"21+\".",
      "In the new look's chat, a message's menu now has Flag, Mention, Block, Time out and Mute, as before.",
      "In the new look, a task's proof photos open full size, with Save on the phone and Download on the web.",
      "Cards Frapp Intelligence makes no longer show \"No longer waiting\" right after it makes them.",
    ],
  },
  {
    date: "2026-12-10",
    title: "New in this update",
    changes: [
      "You get a notification when someone reacts to your message in chat.",
      "Save a chat message's photos straight from its menu, and saved photos keep the day they were taken.",
      "Chat messages always run oldest to newest, with the right Today and Yesterday lines.",
      "Invites keep their role when an officer renames the role before the invite is used.",
      "Settings pages open faster in the new look, with each page's data loaded before you get there.",
      "Send in chat and Frapp Intelligence now follows the message box's corners: round by default, on web and phone.",
      "Directory: officers drag members into fraternal order, and Take attendance lists everyone in that order.",
      "Directory: pledge classes are set up in the fraternal order view, which replaced Settings' Pledge class page.",
    ],
    web: [
      "Frapp links in a chat message now open in the same window instead of a new tab, so you keep your place.",
    ],
    phone: [
      "On Android, a chat channel's push notifications now stack into one notification that lists its latest messages.",
      "Chat in New Frapp now shows the photos, files and GIFs sent in a message.",
    ],
  },
  {
    date: "2026-12-09",
    title: "New in this update",
    changes: [
      "Channels open faster, with their messages, reactions and files in one read.",
    ],
  },
  {
    date: "2026-12-08",
    title: "New in this update",
    changes: [
      "A chat that opened with only its newest message now loads the messages before it.",
    ],
  },
  {
    date: "2026-12-07",
    title: "New in this update",
    changes: [
      "Suggested tasks on minutes stay in the minutes' order after an officer edits them.",
      "Chat cards and downloaded reports name a member without a display name instead of leaving a blank.",
      "Minutes: an action item posted up for grabs gets its checkbox, ticked once whoever claims it finishes.",
      "A poll that can't post because Polls is off now says why and offers Discard instead of Retry.",
      "Task photos on a busy board all load now, instead of some staying blank.",
      "A sign in with Google or Apple that went stale now says so and asks you to try again.",
      "A channel's Links now lists your own sign-up links and ones you marked Done or Hidden, marked as such.",
      "Opening a channel no longer shows it as empty for a moment before its messages load.",
      "Your profile now has First name and Last name fields.",
      "A repeating event keeps naming its usual day when one meeting is moved, or a short month shifts it.",
      "Settings: a renamed chapter still sees its organization's own colors first when picking the accent.",
      "Ask can put all-day, time TBD, tentative and on-the-calendar-only events on your calendar, up to ten at once.",
    ],
    web: [
      "A thread reply's reminder, link or notification now opens its thread at that reply.",
      "Your profile won't save a blank name, or undo an edit you made on another device.",
    ],
    phone: [
      "In chat, a tap on a card puts the keyboard away, as a tap on a message does.",
      "A deleted message's push now leaves your notifications when you next open the app.",
      "In an archived group chat, polls, sign-ups and forms no longer offer taps that can't go through.",
      "A chat message you send while the last one is still sending now goes at once, instead of nothing.",
    ],
  },
  {
    date: "2026-12-06",
    title: "New in this update",
    changes: [
      "Chat notifications now show each message's text, even when someone sends several in a row.",
      "Any member can now mention @everyone, @here and your members tier in chat.",
      "The Everyone role always keeps See the full directory, so a member without a base role is never locked out.",
      "Directory search now finds every member whose profile details match, however big the chapter.",
      "Thread replies from someone you unblock show again right away, without reopening the thread.",
      "Minutes drafts keep an action item's owner when the recording misheard their name.",
      "Event cards in chat offer Check-in at the event's current time, even after an officer moves it.",
    ],
    web: [
      "An upload that stops responding now fails with Retry instead of reading Uploading forever.",
      "Hover over a reaction in chat to see who reacted, with you listed first.",
    ],
    phone: [
      "When an app update has downloaded, tap Restart to update at the top to get it right away.",
      "Tapping a push from another of your chapters now switches to that chapter and opens it there.",
      "A check-in code for another of your chapters now offers to switch to it, and one scanned while signed out opens after you sign in.",
    ],
  },
  {
    date: "2026-12-05",
    title: "New in this update",
    changes: [
      "Chat: a message deleted or edited while you were away now updates when you come back.",
    ],
    phone: [
      "Sign in with Apple or Google now tries your browser when the phone's own sheet won't open.",
      "A chat message you left unsent still links its task and reaches the right person after you reopen the app.",
    ],
  },
  {
    date: "2026-12-04",
    title: "New in this update",
    changes: [
      "Chat channels opened from a notification now show where your new messages start.",
      "Channels with imported Discord history open on your new message right away, without loading the old history first.",
      "In a channel, @ mentions offer only members who can read it, and role counts show who it reaches.",
      "Your profile can now show your pronouns under your name.",
      "The agenda keeps every officer's changes when two of you edit it at the same time.",
      "You can add a GIF someone posted in chat to your favorites from the message menu.",
    ],
    web: [
      "An album photo opened full size has Download beside the close, as chat photos do.",
      "In compact chat, a short message now sits on the same line as the name.",
    ],
    phone: [
      "Save an album photo or a chat photo to your camera roll, or a whole album at once.",
      "On iPhone, a channel push from someone with no profile photo shows their initials, not the Frapp logo.",
      "On Android, chat push notifications show the sender's photo, or their initials, like a message app.",
    ],
  },
  {
    date: "2026-12-03",
    title: "New in this update",
    changes: [
      "Chat channels open on your first new message instead of jumping back to older history.",
      "A muted channel no longer lights up in chat or on the Chat tab while the phone app is starting.",
      "Ask Frapp for a member's email or phone, and it shows them under the answer with a copy button.",
      "Copy a member's email or phone number from their profile with one tap.",
      "In chat, names are bolder and a little bigger, with more room between senders so each one stands out.",
      "Frapp Intelligence can now read the spreadsheets and slide decks in your documents.",
      "Frapp Intelligence can now find any file in your documents by its name, including one it can't read.",
      "Frapp Intelligence can now make a task that repeats every week, every other week or monthly.",
      "When Frapp Intelligence drafts points or a task for you, the card now says if it couldn't place a name.",
      "Officers and chairs can now see who came to an event, and ask Frapp, without being able to mark attendance.",
      "A link to a channel's settings opens Channel settings in the phone app.",
      "A thread's reply count no longer counts deleted replies.",
      "The desktop app has back and forward arrows at the top, to return to the channel you were just in.",
      "In the desktop app, closing the window now asks once whether to keep Frapp running or quit.",
      "The desktop app shows one Restart to update button once a new version is ready, in place of the download reminder.",
      "Roles each wear their own color, and say what they can do and who an @mention of one reaches.",
    ],
    web: [
      "Typing @ in a thread reply or a scheduled message's edit lists people to mention, as the message box does.",
      "A message's hover bar stays on one line above it; Save, Edit and Delete are in its … menu.",
    ],
    phone: [
      "Typing @ in a scheduled message's edit lists people to mention, as the message box does.",
      "Long-press a reaction in chat to see who reacted.",
      "Swipe left on the channel list to go back to the chat you last had open, right where you left it.",
    ],
  },
  {
    date: "2026-12-02",
    title: "New in this update",
    changes: [
      "A private channel can keep a photo album too, and only people in the channel see it.",
      "Chat notifies you for every message in your channels, and any channel can follow your setting again.",
      "The desktop app now comes for Linux, and the web app offers the download there.",
      "Chat on the phone no longer leaves a sent message in the box when the keyboard fixes a word after Send.",
      "Officers can open a channel's settings by tapping its name at the top of the channel.",
      "Chat messages can have titles: start a line with # (or ## or ###), use /title, or pick Title from the +.",
      "The desktop app now updates itself while its window is closed, and tells you if it falls behind.",
      "On Windows, closing the desktop app keeps it on the taskbar, so the new message mark always shows.",
      "The task list behind + in chat now shows who has each task, and editing a message keeps its task names.",
      "An event Ask makes for people you name invites just them, and the card lists who each role brings in.",
      "Service hours a member logs now notify the officers who approve them.",
    ],
    web: [
      "When you forward a chat message, you can mention people in your note, and they're notified.",
    ],
    phone: [
      "Tap a channel's name at the top of the chat to open its options, Display included.",
    ],
  },
  {
    date: "2026-12-01",
    title: "New in this update",
    changes: [
      "Minutes action items now carry their context, and suggested tasks show it on the card and keep it in the description. A suggested task no longer goes to someone it is only sent to or about.",
      "Photos you share in chat, albums, tasks and documents no longer include where they were taken.",
      "TikTok links copied from the app now play right in chat, like full TikTok links.",
      "Meeting agendas take sub-items, Tabled marks that feed the minutes, and a New business section open all meeting.",
      "Plan an event with Find a time in chat: propose a few times and everyone marks Yes, If needed or No.",
      "An album can keep a channel's photos: turn on Keep a photo album in the channel's settings.",
      "Documents now shows every folder, even in a chapter with more than 1,000 of them.",
      'Deleted chat messages now disappear instead of leaving a "[message deleted]" line.',
      "Chat: type + to mention a task, which reminds whoever has it, and tasks show how many times they were reminded.",
      "During Hanukkah, chat shows a menorah lit night by night after names and a blue-and-silver background.",
    ],
    web: [
      "Links pasted into a chat message are now clickable on the web and in the desktop app.",
      "The desktop app icon shows a speech bubble for new messages and a count when someone mentions you.",
      "In a browser, the desktop app bar offers Open in the desktop app once you use the app on that computer.",
    ],
    phone: [
      "Take a photo with your camera right from the message field in chat, or into an album from Add photos.",
    ],
  },
  {
    date: "2026-11-30",
    title: "New in this update",
    changes: [
      "Frapp Intelligence shows one quiet line while it works, then how long it thought, and a tap on it shows what it read.",
      "The Directory opens straight on your members, with Actives and Alumni beside its title and select all showing up once you tick someone.",
      "Officers can take roll call on an event: tick off each person who's there and it counts as their check-in, points included, with the check-in code still a tap away.",
      "Chat GIFs play on sight, even with reduced motion on; turn off Play GIFs automatically in Settings to still them.",
      "Groups are gone from Roles: a role with no permissions does the same job, and profiles show class and major under About.",
      "Tasks up for grabs: an officer can change who may claim one in place, without reposting.",
      "Recruitment contacts are a role now: pick one in Recruitment settings to be told about each sign-up.",
      "Chat keeps the day of older messages at the top as you scroll.",
      "Documents on the web filter like the rest of the app: one Filter menu, with what's on shown as chips you can remove.",
      "Meetings: upload the chapter's own minutes file beside Frapp's minutes.",
      "Send a chat message with a day and time, and Frapp offers to put it on the calendar, just for you.",
      "Who's coming can name people now: add anyone to an event, leave one person out, or make a few members Required while the rest of their role stays Optional.",
      "Chat hints spot a meeting you hold every week and offer to make it repeat.",
      'Service hours read the same everywhere, "1h 30m", and the phone shows this semester, all time and pending.',
      "Points standings show a tie once and mark your own row.",
      "Chat hints offer to make a task when you ask someone in a message to do something.",
      "An event that runs past midnight stays on today's events list while its check-in is open.",
      "Chat notifications can now ring for every message in every channel, set once in Settings.",
      "Officers can choose who can @mention a pledge class, class year or major in Pledge class settings.",
      "Photo albums: anyone can make one for the chapter from their own photos or photos already posted in a channel everyone can read.",
      "Events wear their type's color on Activity and the Calendar, and officers can pick each type's color.",
      "Chat moderators can mute a member in one channel or in every channel until they unmute them.",
      "Filter alumni by graduation year, city or company from one Filter menu, picking from what alumni have shared.",
      "Ask Frapp for a task with no deadline and it makes one with no due date.",
      "A link in a chat message now shows a preview card with the page's title and image.",
      "Grads can post in any channel whose settings let them, not only in their own channel and DMs.",
      "The Calendar marks an event that's on right now.",
      "Channel settings now say Open to everyone or Only chosen roles, and name who each channel reaches.",
      "YouTube, Instagram and TikTok links in chat play right in the message: tap the video to start it.",
    ],
    web: [
      "Hover a chat message's time to see its full date and time.",
      "Menus on a narrow screen now open their choices inside the menu, not off the screen's edge.",
      "A bar at the top of the web app offers the Frapp desktop app for Windows and Mac.",
      "The Directory and Backwork say when your role can't open them, instead of failing to load.",
      "The Calendar no longer lists your overdue tasks; they stay in Activity's To do.",
    ],
    phone: [
      "The event editor's Save and Discard now sit below the status bar, where you can tap them.",
      "Minutes with nothing posted yet now say where they'll be filed, with New minutes for whoever records them.",
      "The chat message box grows with what you type, up to six lines, before it scrolls.",
      "A task's photos open full screen on black, swiping between them the way an album's photos do.",
      "A chat message's photos open full screen on black, swiping between them the way an album's photos do.",
      "The Chat tab shows a dot when a channel has unread messages, and a red count when someone mentions you.",
    ],
  },
  {
    date: "2026-11-29",
    title: "New in this update",
    changes: [
      "Activity's Tasks you assigned now counts every task you handed out, not just the first 25.",
      "Everyone who can read posted minutes now sees who has each action item's task and whether it's overdue.",
      "Logs in Chapter settings now name who or what each change was about, like the member whose profile was edited or the role someone joined.",
      "Joining a chapter with a second account now asks whether you are already a member, so you can sign in with your other account instead of showing up twice.",
      "What's new now shows each change as its own card, led by the icon of the part of the app it touches.",
      'Notifications and repeating schedules now write dates out in full too, such as "Monday, November 9" and "Every Monday and Thursday".',
    ],
    web: [
      "Signing in with an email you were invited on takes you straight to your invite, without chat showing first.",
      "Backwork shows each course code once, and every kind of file wears its own tag colour.",
      "Backwork filters by course, professor, term, type and copy from one Filter button, and what's on shows as chips you can remove.",
      "Times for a task, a scheduled message and a message reminder take a typed time like 7pm or a pick from a short list, like the rest of the app's time fields.",
    ],
    phone: [
      "You can now record a meeting even where Frapp can't write recordings out: the audio stays on your phone for a week so you can listen back, and you can have it written out later once that's turned on.",
      "Opening the app with no connection after a while away no longer signs you out; it picks your session back up once you're online.",
      "Opening a chat that was deleted now says it's no longer available instead of trying to load it.",
      "Check-in now shows the event's name above a scan frame, with the check-in zone as a small tag, instead of a paragraph of instructions.",
      "Opening the app names everyone in chat straight away, and the Calendar shows your month while it refreshes.",
      "Resources has one Filters button beside the search, holding the folder, filters and order together, so your files start right under it.",
      "An empty Messages, Notifications or Search screen now says what will show up there, and Messages offers New message, instead of one grey line.",
    ],
  },
  {
    date: "2026-11-28",
    title: "New in this update",
    changes: [
      "There's a new Holiday chat background, deep green with a soft red glow and gentle falling snow.",
      "Chapter settings' name, identity, vocabulary, mark and accent now save as you go, with no Save button to press.",
      "Rename a file or move it to another folder from its menu, without uploading it again.",
      "In Chapter settings, Privacy and AI are now short lists of switches with one line each, and on your phone each opens its own screen from Chapter settings, with Chapter AI in Settings going straight to it.",
    ],
    web: [
      "Discord import, Reports and Study zones in Chapter settings now use the same tidy rows as the rest of settings, with Discord import's progress showing right on the Chat page.",
      "In Resources, Back now closes the Upload, Import a folder and clean-up panels, and a reload opens the same panel again.",
      "Chapter settings' Semester page now shows when the current semester started and when the next can begin, and starting a new one opens its own page with the dates filled in.",
    ],
    phone: [
      "The Directory's filters, sort and standings period are now in one Filters sheet, and the filters you turn on show as chips under the search, each one tap to remove.",
    ],
  },
  {
    date: "2026-11-27",
    title: "New in this update",
    changes: [
      "A channel's settings now open as one page of rows, with its access, defaults, pinned messages and reports each a tap away, and each change saves as you make it.",
      "Files from your chapter's Google Drive now show the Drive mark and open in Google Drive, so you can edit the real copy there.",
      'In chat, the name above a message no longer shows a stand-in like "Member d902ff" for a moment while names load; a short grey bar holds its place until the real name arrives.',
      "You can now upload a new version of a file in Documents, and it takes the old one's place, keeping its folder, pins, stars and links.",
      "The Calendar shows the chapter's events and birthdays; your tasks live in Activity, and the Calendar's Tasks key puts them back on the calendar if you want them there.",
      "You can link Google or Apple to the account you already have in Settings, so either one signs you in, and unlink one you no longer use.",
      "In Chapter settings, pledge classes and member fields are now lists where each one opens its own page, and a member field can now be renamed, reordered and have its options changed.",
      "Chat notifications for messages sent in a quiet hour no longer go missing: they now arrive, a few seconds late at most.",
      "Officers can now make any action item in posted minutes a task and assign it to people, even after the suggested tasks were gone through or dismissed.",
    ],
    web: [
      "In Documents, Back now returns to the folder or file you had open, and a reload or a shared link lands on the same folder and file.",
      "In Activity, Back now returns to Everyone's tasks, the Archive or the task or item you had open, and a reload or a shared link lands on the same place.",
      "In Recruitment, Back now returns to the view or prospect you had open, and a shared link to a prospect opens them.",
      "In the Directory, Back now returns to the tab or member profile you had open, and a shared link to a member's profile opens it.",
      "On your profile, closing Points, Service hours or Study now goes Back, so Forward reopens it.",
      "In the Calendar, Back now closes the event or the hour grid you opened, and a reload or a shared link lands on the same day and event.",
      "In Chat and Messages, Back now returns to the conversation or thread you were reading, and a reload or a copied address opens the same conversation and thread.",
      "When you come back to the dashboard, your name, your chapter, the sidebar, members' names and the calendar show right away while they refresh.",
      "In Chapter settings, Back now returns to the row or page you were on, and a reload or a copied address opens the same page, including a study zone's editor.",
      "The Directory's filters and sort live in one Filter button beside the search, and the filters you've turned on show as chips you can remove.",
    ],
    phone: [
      "In Chapter settings, the Announcements page's channel row now opens that channel's settings.",
      "The + is now New: Frapp Intelligence sits at the top of it, above your shortcuts, and the bar that sat above the tabs is gone.",
      "Tasks are part of Activity now: your own sit in Mine with what's up for grabs, officers see the chapter's tasks under Everyone's, and your house rank is on You.",
      "A link to an event, task, member, prospect or conversation on the web, tapped in a message, now opens that screen in the app.",
      "Chapter settings now has Pledge class and Member fields, so you can add a class, move members into it and set up the chapter's own questions without a computer.",
      "The pencil at the top of Messages now opens New message, where you pick one person to message or several to start a group.",
    ],
  },
  {
    date: "2026-11-26",
    title: "New in this update",
    changes: [
      "Signing in or confirming a new account by email now gives you a 6-digit code to type right where you asked for it.",
      "You can ask for more time on a task with a reason, and up to a day with a good reason is granted right away; officers can mark a task's deadline as fixed.",
      "Section titles such as Pinned and Committees are smaller and quieter, in plain sentence case instead of capital letters.",
      "Events can now be all day or span several days, have a time to be decided, be marked tentative, or sit on the calendar only for information, with no check-in or points.",
      "Roles and groups settings read as simple lists now, the same in the app and on the web, and officers can add, rename, reorder and delete roles and tiers, and make, fill and delete groups, from either.",
    ],
    web: [
      "Tasks are part of Activity now: your own sit in Mine with what's up for grabs, and officers see the chapter's board under Everyone's.",
      "Buttons, fields and rows are more compact, so the sidebar shows more of your channels and lists fit more on screen.",
    ],
    phone: [
      "Officers can now turn each module on or off, set its rules and goals, change who can do what, and edit recruitment's stages, tags and interest form from Chapter settings, as on the web.",
    ],
  },
  {
    date: "2026-11-25",
    title: "New in this update",
    changes: [
      "Posted minutes are now filed in Documents, in a Minutes folder that only the people the meeting invited can see.",
      "Recruitment has an interest form: open it from the Recruitment settings page, share its link or a QR code, and each person who fills it in lands in your pipeline's first stage.",
      "When an unread channel is scrolled out of sight in your channel list, a New unreads pill at the top or bottom takes you to it, in red when someone mentioned you.",
      "Frapp Intelligence gives shorter answers, says plainly when something isn't yours to see, and can tell whoever approves service hours which entries are waiting on them.",
      "Folding a channel category no longer hides what's new: channels with unread messages stay in view under it until you read them, and a category's menu folds or unfolds them all at once.",
      "A connected Google Drive folder now says how it's syncing right in Documents, with how many files and folders it left out and why, and officers can sync or disconnect it from there.",
      "Officers can time out a member who's spamming, so they can't post or react in chapter channels for a few minutes up to a week, and they're told until when.",
      "Officers can make a task straight from an action item in posted minutes and pick who it's for right there, without paging through the suggestions.",
      "After you join, About you has a See more section for the details your chapter keeps, like an emergency contact or T-shirt size, and says who can read each one.",
      "Documents opens faster in a chapter with a lot of files: the first files show right away and the rest load as you scroll.",
      "Frapp Intelligence now knows who uploaded a document and who posted minutes, finds replies in threads, and asks which event you mean when two different ones share a word.",
      'Opening a channel or direct message with unread messages now takes you to the first one, under a "New messages" line, and a button at the top shows how many are new and takes you back to them, with Mark as read beside it.',
      "Search opens on your unread channels and the ones you opened lately, and finds a channel from its first letter.",
      "Settings is now a short list that opens a page for each part, with all your notification choices together on one page.",
    ],
    web: [
      "Documents, minutes and Backwork are one Resources row in the sidebar, in place of Meetings, Documents and Backwork.",
      "Rush fits beside chat: stages with nobody in them fold to their names so the full ones keep their room, and the views, search and New fold into icons when the page is narrow.",
      "School and council shows your school by its name, without the made-up initials badge beside it.",
      "Each module's page in Chapter settings shows who can do what and its goals at a glance, and opens each one, like the ledger or a permission, on a page of its own.",
      "Plan and billing now shows your plan as one row, with what it includes and your member invoices each on a page of their own.",
      "Cmd+K, or Ctrl+K, opens Find from anywhere, even while you're typing a message.",
      "The dashboard opens faster when you come back to it, and while the sidebar loads it shows placeholder shapes instead of empty gaps or a stand-in name.",
    ],
    phone: [
      "On iPhone, chat notifications now show the sender's profile photo, the way your other messaging apps do.",
      "Officers can now change the chapter's name, logo, short name, identity, organization type, words and birthday posts from Chapter settings, as on the web.",
    ],
  },
  {
    date: "2026-11-24",
    title: "New in this update",
    changes: [
      "After you join a chapter, a new About you step asks for your phone, major, graduation year and birthday when any are missing, and you can skip it.",
      "Tasks past their due date now sit under their own Overdue heading at the top of My tasks, above Today.",
      "Officers can attach files, minutes, events, chat messages and web links to a task or an event, each shows by its current name, and anything you can't open says so instead of showing its name.",
      "An officer can now give the president, or anyone ranked above them, roles ranked below their own and take those away, and set their pledge class and order number.",
      "The assistant is now called Frapp Intelligence, on the web and on your phone.",
      "Officers no longer see Send back on a task they completed themselves, and Mark not done takes it back instead.",
      "Recruitment cards now offer Vote and Extend bid only to roles your chapter lets do them, and show a candidate's vote count only to roles allowed to see results.",
      "Officers can now add more people to a task they already sent to a group, and each new person gets their own copy.",
      "Your phone now gets chat notifications when Frapp is open in a browser tab you aren't looking at.",
      "Add your T-shirt size, allergies, an emergency contact and your chapter's other details under More details on your profile, and see who can read each one.",
      "Recruitment has its own page, with your prospects on a board or in a list, stages your chapter can rename and reorder, tags, star ratings and notes only the chapter sees.",
      "Mine and All above a meeting's action items are now plain words instead of a boxed switch, and the small pickers inside forms, like Repeat and Proof, are a quiet gray instead of your chapter's color.",
      "After you join a chapter, you can add your school and verify your school email with a code, or skip it for now.",
      "A link attached to an event or a task that won't open on a phone, like an address with no real website behind it, is now refused when you add it, and one already attached shows as text instead of opening a page that can't be found.",
      "Recruitment now tracks who's talked to each prospect: log a text or call in two taps, give a prospect an owner, set a follow-up that reminds its owner the morning it's due, and see who has gone quiet too long.",
      "If you've verified your school email, you can start your school's council (IFC, Panhellenic, NPHC, MGC or another), pick your own title, and rename every role.",
      "Channels always appear in your chapter's order now, so the channel filter no longer offers Recent or A to Z, and the views in form responses, the GIF picker, Catch me up and the picker for who gets a task are plain words instead of a boxed switch.",
      "Recruitment now tracks bids: extend one, record an acceptance or a decline, and see a recorded acceptance wait until the prospect confirms it from an email or an officer does. A new Summary view beside the list shows the whole pipeline at a glance.",
      "Role and group colors have a much bigger picker: thirty readable colors, the colors your chapter already uses, and any custom color by hex, now on your phone too.",
      "A council can invite its school's chapters and answer their requests to join, and sees its member chapters in its own Chapters list.",
      "Your points, service hours and study hours now open from your own profile, and the Directory sorts the chapter by points or service hours for this semester, this month or all time.",
    ],
    web: [
      "Chapter settings is shorter: the chapter's name and school sit on top, and each section is one tap away.",
      "Tasks, the notifications list, the service leaderboard, event attendance and chat reports show their views as plain words beside the title instead of a switch or tabs.",
      "Your channels now stay in the sidebar on every page, with New, Search, Activity, Messages, Calendar, Resources and Directory above them, and your own menu at the bottom.",
      "A chapter's officers can confirm their school and ask to join its council, or answer the council's invitation, from School and council in the chapter menu.",
      "When chat is narrow, such as beside a page, the channel's name keeps its room in the header and Threads moves into the channel menu.",
      "Officers adjust a member's points from that member's card, and the chapter's points ledger and reviewed service hours now live in Chapter settings.",
    ],
    phone: [
      "You can link your Discord account from Settings, so the messages you wrote in your chapter's old server show under your name.",
      "Edit on an event card in Ask Frapp now opens the event form right in the card, with your question still above it.",
      "Notifications shows All and Unread as plain words beside the title instead of a bar across the top of the list.",
      "Continue with Google now opens Google's own sign-in sheet instead of a web page.",
    ],
  },
  {
    date: "2026-11-23",
    title: "New in this update",
    changes: [
      "Event cards from Ask now invite the right people, such as only your cabinet for a leaders reception, and follow who an earlier event of the same name invited.",
      "An event's page now follows its clock on web and phone: before check-in opens it shows the details and who's coming, while check-in is open it leads with check-in and gives officers the attendance list, and afterwards officers see who came.",
      "Picking a type for an event or a document now happens in one menu you can search, where you can also make a new type and rename or delete one without leaving it.",
      "Ask Frapp can make a task for several people, a role, a tier or a group, and set its points, proof, steps and who it is from.",
      "Who's coming on an event can now be set for a whole tier, such as Cabinet, and roles added to that tier later are included.",
      "An officer can now give or take away roles ranked below them on a fellow officer of the same tier, such as making a fellow cabinet member a committee chair, without the president.",
      "A task's proof link has to be a full web address now, and an older one that goes nowhere shows as text instead of opening a \"server can't be found\" page.",
      "An officer can now set the pledge class and order number of a fellow officer of the same tier, and fix their name and graduation year, without the president.",
    ],
    web: [
      "Ask Frapp opens as its own page with chat beside it, so answers have room and the rest of the app stays usable while you ask.",
      "Edit on an event card in Ask Frapp now opens the event form right in the card, with your question still above it.",
    ],
  },
  {
    date: "2026-11-22",
    title: "New in this update",
    changes: [
      "Phone numbers on profiles format themselves as you type and read the same tidy way everywhere they show up.",
      'When a role can\'t be given, the list of roles says why, naming the permission your role is missing, instead of a vague "ask an officer".',
      "A task can now have no due date: leave Due empty, or pick No due date, and it waits under its own No due date heading in My tasks without ever going overdue.",
      "Ask Frapp's answers now flow in smoothly, and a long question you paste folds behind Show more.",
    ],
    web: [
      "Reopening Ask Frapp lands on your newest messages, and a new question moves to the top while Frapp answers under it.",
    ],
    phone: [
      "Officers can add a channel or a role from Chapter settings: a role takes a name, a tier and a color.",
    ],
  },
  {
    date: "2026-11-21",
    title: "New in this update",
    changes: [
      "The + in a conversation is down to the things people post most, and its Task option now lets you find any task you can see and post it into the conversation.",
      "You can @ a major now, like @Mechanical Engineering, to ping everyone in your chapter with it, and the Major field on your profile suggests the majors your chapter already has.",
      "Start minutes with No meeting when there isn't one on the calendar yet, and link the meeting before you post them. Minutes now read Not started, Drafting, or the name of whoever is recording.",
      "A suggested task from minutes can go straight onto the next meeting's agenda instead, or wait for that meeting to be scheduled.",
      "An event that's happening right now shows at the top of Chat and Activity, with when it ends and whether you've checked in.",
      "Officers can make a new event type right from the Type menu while creating an event, and on your phone that menu no longer covers the whole form.",
      "A meeting's agenda is set once the meeting starts: items can still be checked off, but not added, moved or removed. On the phone, an event's details, agenda, attachments and notes now sit on raised panels.",
      "You can @Freshmen, @Sophomores, @Juniors or @Seniors to ping a whole class, worked out from graduation year and moving up each June, so your chapter no longer needs a role per class.",
      "The GIF picker has a Favorites tab: star a GIF to keep it there, in every chapter you're in.",
      "Officers can now stop members from changing their own name in Chapter settings, and every name change shows in the chapter's audit log with the old and new name.",
      "A member's profile now leads with their three highest roles, and +N more opens the rest right where they are.",
      "The chapter's record of officer changes moved out of chat into Logs in Chapter settings, where officers can filter it by kind, person and time.",
      "Someone who joins now holds only Everyone, which opens the channels the whole chapter can see, until an officer gives them New Member, Actives or Alumni, and a member holds just one of those three at a time.",
      "Activity now shows just what you have to do and what you have running, with your week as a small ring beside the title, This semester on your profile, and each channel's sign-up links in its own menu.",
      "Officers can filter Members to the people with no base role yet, and the join notice says when someone arrives without one.",
      "When a photo chat background can't be set, you now see why, such as a file that's too large or the wrong type, instead of \"Try again in a moment\".",
    ],
    web: [
      "Right-click a document for its actions.",
      "Role and group colors can be any hue now: pick a swatch or slide to your own, and each color is adjusted so names stay easy to read, with red and gold kept for alerts and Frapp itself.",
      "An invite link opened on your phone now takes you straight into the app, so you sign in once instead of twice.",
    ],
    phone: [
      "The app opens straight to your last chat instead of waiting on the logo, then catches up in the background.",
      "Menus are smaller and open right where you tap, instead of the system sheet that covered the screen.",
      "Every chat box has a mic: talk, tap the check, and your words land in the box for you to read and send, tidied up in channels.",
    ],
  },
  {
    date: "2026-11-20",
    title: "New in this update",
    changes: [
      "Event rows now say when an event starts and ends, not just when it starts.",
      "Tapping Get Frapp on an invite link copies the invite, so after installing, one tap on Paste opens your chapter's invite.",
      "The app's dark surfaces are a softer near-black now, with gentler steps between the page, cards and menus.",
      "Each Coming up date in minutes now says when it's on the calendar or has a task, and its ⋯ menu adds it to the calendar, makes it a task or copies it.",
      "Officers can give someone a role or put them in a group right from their profile, Chapter settings keeps roles and groups on one Roles and groups page, and the Directory can filter by group.",
      "You can join a chapter at 17, and Frapp AI asks you to confirm you're 18 the first time you use it.",
      "Each Coming up date in minutes now has Remind me in its ⋯ menu, which sends you a notification the evening before, or that morning.",
      "When someone joins, you hear about it once they've added their name, so the notice says who joined.",
      "Right after you join a chapter you add your name and photo on one screen, and Frapp AI waits to introduce itself until you first use it.",
      "A member's profile shows Message as a small button under their name instead of a wide bar.",
      "Your first chapter channel now greets you with a welcome card showing the next two events and a quick way to finish your profile, in place of the old tour.",
      "Officers can now have a chapter link out for each role at once, such as one for the pledge class and one for brothers, and pick the role when they make one.",
      "Officers who post minutes now get a quick review that turns each upcoming Coming up date into a task, with the person the minutes name filled in.",
      "A chapter can now let its top officers give and take away roles at their own level, such as one officer making another Stewardship Chair, by turning on Give roles at your own level in Roles and groups.",
      "Invite emails now lead with your chapter's name and open the invite from one button, with no long link to copy.",
      "Role and tier settings no longer show two switches that did nothing, Post announcements and Post in the alumni channel.",
      "The members list beside a channel now runs tier by tier, President first, with each officer's title under their name.",
      "A finished task now says who marked it done and when at the top, with their proof under it, and its history shows it too.",
      "Meetings now read in date order with the next meeting on top, and an officer can mark a past meeting as having no minutes.",
      "A channel deleted while you have it open now says it's no longer available, instead of trying to reconnect forever.",
      "Chapter settings → Roles and groups has an Add role button under Non-chapter business, so an officer can make a role members pick themselves, like an intramurals team, in one step.",
      "A task given to everyone, or to a role or group, still says who it went to and how many have finished it when it shows in your own tasks, and marking it done still finishes only your part.",
    ],
    web: [
      "Rows show more at a glance: an event says when check-in is open, a task says how it repeats and how far along its checklist and photos are, and a study session says which zone it was in.",
      "Clicking someone in the Directory opens a small card beside them instead of taking over the page.",
      "Long dropdowns, like the channel picker in chat settings, now stay inside the window and scroll, so every choice can be reached.",
      "In Settings → Chat, click a category to see its channels, and click a channel to open its settings.",
      "Event forms now group their settings in three framed boxes, and the day, times, points and every menu look like fields you can click.",
      "Setting up a pledge class is quicker: the member search lists everyone as soon as you click it, and you set the order by dragging names instead of typing numbers.",
      "A member's card in the Directory now opens under their row, fully on screen, and the roles and groups list stays open so you can give several in one go.",
      "Events filters open from one Filter menu, and the filters you've turned on show as chips under the header so you can remove one with a click.",
      "Tasks now opens on your own tasks, with a My tasks / Everyone's switch and one Filter button beside New task, and the add row shows only once you press New task.",
    ],
    phone: [
      "Documents now say when they take effect, and study sessions show the date and time the same way the web does.",
      "Opening an invite to another chapter now lets you join it right in the app, without signing in again.",
    ],
  },
  {
    date: "2026-11-19",
    title: "New in this update",
    changes: [
      "Documents now shows every file, however many the chapter has, instead of stopping at the newest thousand.",
      "New event is easier to fill in: every setting is one row you can read at a glance, types come from a short searchable list, and Create sits at the top, the same on the web and on your phone.",
      "A long transcript pasted into your notes now folds into a card you can view or remove.",
      "Minutes now open with the TL;DR, then the dates coming up, bold decision headlines and a checklist of action items with yours first, and the menu at the top right changes the meeting's name, time, type and who was there.",
      "A task made from minutes now names its meeting as it's called today, with a link to the minutes, and a long task title wraps so you can read all of it.",
      "Minutes for a meeting whose name doesn't suggest a type are filed as Other, and no longer pull in the last chapter meeting's action items.",
      "A suggested task that looks like one you already have now shows the two side by side, so you can mark it as that task, and its action item follows it, or create it anyway.",
      "Catch me up now opens right at the top of the channel or thread you are reading, so it no longer covers part of the screen.",
      "Officers can make one chapter link from Invite members that anyone can join with for 7 days, to post in your group chat or Discord, and turn it off anytime.",
      "Drafting minutes starts from one box now: paste your notes or a transcript, watch each step with a clock while it writes, and get a notification when the draft is ready, with only the sections it filled in to read over.",
      "When a meeting's minutes haven't been posted, you can tap Request minutes on the event to remind whoever is writing them.",
      "Search settings from the top of Chapter settings and Settings, or from search, and it takes you straight to the setting you meant, even if you call it something else.",
      'Each suggested task is now one tidy card with who and when as chips, Create task, and a ⋯ menu for changing, dismissing or reporting it, shown one at a time with "1 of 8" on the web and your phone.',
      "A role an officer gives you now stays until an officer takes it off; you can still leave the roles you picked while they're offered.",
      "Officers who invite members or manage roles can filter the Directory to see who has the phone app with notifications on, who turned them off, and who only uses the web.",
      "An event's Minutes now says when they were posted, how many decisions and action items they hold, and the first line of the TL;DR, so you can see what happened before opening them.",
      "For officers who take minutes, Meetings on the web and Minutes on the phone now start with the meetings that ended without minutes, each with Start minutes, and end with the next meeting coming up, so none get forgotten.",
      "The calendar now shows the time a task is due, and a task due at a time sits at that hour in the day view.",
      "Chapter settings and switching chapters now live in one place: tap your chapter's name at the top left.",
      "Add an event's agenda while you create it, and set its time as a day with a start and end, plus one tap for how long it runs.",
      "An event's page now shows its details first, then its agenda, then attendance, and agenda items are dragged into order and checked off once the meeting starts.",
      "An invite link now opens a card showing the chapter and who sent it, and one tap on Apple, Google or your email signs you in and joins.",
      "When someone joins with your invite, you now get a notification instead of a message in your DMs.",
      "Personal invites now last 7 days, and a link that has run out lets you ask the sender for a new one in one tap.",
      "Each minutes on Meetings now says what happened, its first TL;DR line, under how many decisions and action items it holds.",
      'Dates are written out, such as "Friday, November 6" and "Due November 14", instead of "Fri, Nov 6".',
    ],
    web: [
      "On a wide window, Ask Frapp now stays at the bottom of the sidebar, so it no longer moves as you open chat or a page, or covers what you're reading.",
      "You can now set how many minutes before an event check-in opens when you make or edit it.",
      "With a page open on a wide window, the page now gets the main space and chat sits in a narrower panel on the right that you can drag wider, so lists and names no longer get cut off.",
      "Events is now one list of events, tasks and birthdays by day, each in its own colour, with a small month beside it to jump to any day.",
      "Documents shows your files sooner: search and one Filters menu sit above the list, each file is tinted by its folder, and a file's actions appear when you point at it.",
      "An invite link opened on a phone now walks you through getting the app first, then opens your invite in it, so you sign in once.",
      "New members whose chapter has no default channel or #general now open on a channel they can post in, not the audit log.",
      "A profile, a new channel or an event form opened from chat now opens in the chat itself, so the page beside it stays in view.",
      "You can give a task to a whole tier like Exec board, and mark a task as from a tier, role or group so everyone in it can follow how it's going.",
      "Taking attendance gives each member one row with Present, Late, Excused and Absent, with filters to see who is still unmarked.",
      "Every page's main buttons, like New event, New minutes, Upload and Log service, now sit in the page's own header next to its title instead of on a row of their own, and every New button looks the same.",
    ],
    phone: [
      "Officers can change a task's title, notes, due date, points and more right on the task's page, and each change saves as they make it.",
      "Tapping someone in the Directory or in a chat now opens their profile as its own page, and the Directory keeps one simple list with calmer filter chips.",
      "Tasks puts your tasks first: your points sit in one quiet line, a task up for grabs opens on its own page, and New event on the Calendar now sits at the bottom like New task.",
      "While minutes are drafted from your notes, Drafting and Stop stay at the bottom of the screen.",
      "Tasks can repeat every day, week or month: pick Repeat when you make one, and a new one appears each time the last one comes due.",
      "You can now give a task to a whole tier like Exec board, and mark a task as from a tier, role or group so everyone in it can follow how it's going.",
      "Edit minutes is now in the minutes menu, so you can fix any section, add decisions with their vote count, and give action items an owner and a due date.",
    ],
  },
  {
    date: "2026-11-18",
    title: "New in this update",
    changes: [
      "A meeting's transcript now opens on its own page instead of under the minutes.",
      "Typing @ in a channel now lists Frapp first, so you can ask it a question right where you are.",
      "Suggested tasks from minutes come one at a time, with who and when filled in where the minutes left them out, and action items tick themselves off as their tasks are done.",
      "Drafted minutes leave out side conversations and remarks about people, and spell misheard names the way your roster does.",
      "Officers can now give a task to everyone in a committee or group, or to a few people at once, and put a task up for grabs so the first person to claim it gets it.",
      "Drafted minutes now list last meeting's open action items, each marked reported done, carried over, or not mentioned for you to confirm, and ask about usual reports missing from tonight's notes.",
      "A task suggested from the minutes can now go to a committee, a few people, or up for grabs, with the same picker as the Tasks page.",
      "Minutes now open with a TL;DR: a few short lines saying what was decided, what you need to do and by when, and what's coming up.",
      "Activity's cards are now yours to arrange: Edit Activity at the foot of the page hides a card, brings it back or moves it, and your phone and the web keep the same order.",
      "Messages now show when each conversation's last message was sent, and your own direct messages show one check once sent and two once read, with a Read receipts switch in Settings to turn that off.",
      "Minutes now keep a list of what was tabled, and a draft picks it up from your notes or the recording.",
      "An upcoming meeting's agenda now suggests items, starting with what earlier meetings tabled, so you can add them in one tap.",
    ],
    web: [
      "The search bar only searches now, and Ask Frapp has its own bar at the bottom of the page.",
      "In Activity, a task you sent to everyone is now one row with their faces and how many are done, and clicking it opens the task on the Tasks board.",
    ],
    phone: [
      "Tapping a detail on your profile, like your bio or your birthday, now opens the editor right at that field with the keyboard ready.",
      "Minutes open as a note you type in while the meeting records, with the recorder as a bar at the bottom, and a chapter without AI drafting can now write the summary and post minutes from the phone.",
      "Opening the app now shows the Frapp logo until your chats are ready, then goes straight to them instead of grey placeholder rows.",
      "Adding agenda items to an event keeps the box you type in, and the item you just added, above the keyboard.",
      "While a recording turns into minutes, the step under way now says what it is doing, such as Drafting, with a spinner.",
      "Tap the mic in Ask Frapp to talk instead of type: your words land in the box tidied up, without the ums and with punctuation, ready to edit and send.",
      "Minutes are easier to find: each has a coloured tile for its meeting type and tags for drafts, recordings, decisions and action items, and once you have more than a few, a repeating meeting folds into one series with its own list, alongside search and type filters.",
      "The top of Activity now shows the one thing waiting on you, like a meeting tonight, a mention or a sign-up, with the next few beside it.",
      "After time away, the top of Chat shows the channels with something new since you left, with your mentions first.",
      "Long-pressing a message opens its menu where the keyboard would be, so the message stays in view above it, highlighted.",
      "Tapping a task now opens it as its own page with its steps, proof and history, and officers can take people out of a task sent to everyone.",
      "A repeating meeting's series screen now lists only the action items still open across all its minutes, and an item drops off once the task it became is done.",
      "Press and hold a task or an event to mark it done, edit it, hand it to someone else, duplicate it or delete it, with each choice shown only to people allowed to use it.",
      "In Activity, a task you sent to everyone is one row with their faces and how many are done, a task opens its own page, and a long press on a task or event shows its actions.",
      "Officers can confirm a finished task or send it back, with a reason, right from the task's page.",
    ],
  },
  {
    date: "2026-11-17",
    title: "New in this update",
    changes: [
      "A task due at a time now reminds you about an hour before it's due, saying how long is left, instead of two hours before.",
      "Ask Frapp now opens on a greeting and a few questions you can tap, and tells you what it can do the first time you open it.",
      "A connected Google Drive folder now brings in files from folders inside folders, not just the first two levels down.",
      "Nudge cards on Activity no longer need your chapter to have Ask on: they're on unless your president turns them off in Chapter settings, and you still choose for yourself whether Frapp AI is on.",
      "When an event moves to a new time on the same day, you now get its starting-soon reminder for the new time.",
      "A chapter's AI features now start on, so Ask Frapp, minutes from notes and channel summaries work from day one; the president can turn any of them off in Chapter settings.",
      "Documents shows a chapter's folders as a tree, so folders inside folders, like a synced Google Drive, read the way they do in Drive.",
      "Officers can give a task to everyone: each active member gets their own copy, with their own progress, proof and points.",
      "Drafted minutes now list what the meeting actually decided, with the amounts and conditions, and leave out procedural votes like moving on to new business.",
      "Frapp's entries in the audit log can no longer be deleted, and nothing there can be newly pinned or flagged.",
      "Settings has a Linked apps page: Google Calendar, Discord and the ways you sign in each show a green check when connected, and red when they need reconnecting.",
      "Drafted minutes now come with full notes, topic by topic with every point and detail, and posted minutes keep the meeting's transcript for members to read and for Frapp AI to answer from.",
      "Sharing your birthday with your chapter is now one clearly labelled switch on your profile, shown once you enter the date.",
      "While Ask Frapp works, you now see each step it takes and what it found, folded into one row you can tap open once the answer arrives.",
      "Ask Frapp's answers now show bold, lists and code the way chat does, instead of the asterisks and dashes they were written with, and copying an answer leaves those out.",
    ],
    web: [
      "Uploading a zip file in Documents now tells you to unzip it and use Import a folder.",
      "Your active threads now sit under their channel in the channel list, so you can open one in a click and see at a glance which have new replies.",
      "Tasks can repeat every day, week or month, and a new one appears each time the last one comes due.",
      "The task board shows a task for everyone as one tile, with how many are done and who is left.",
      "A backwork upload that stops responding now says so and offers Try again, instead of spinning forever.",
      "Minutes now put decisions and action items right under the summary, tag the action items that are yours, and show the discussion one topic per line.",
    ],
    phone: [
      "Threads you're in now sit under their channel in Chat, as in Discord, instead of in a separate Threads list.",
      "Your points sit quietly at the top of the You tab, and your service and study hours show on their rows instead of in big cards that mostly read zero.",
      "Documents' sort and filters are each a tap away: Type, Uploaded by and Date added are chips that open a list, and the order sits over the list.",
      "The + menu can now record a meeting: tap Record meeting, read the notice to the room, and the minutes open already recording. It also starts new minutes and opens search.",
      "Frapp AI and Nudges on Activity now have their own AI section in Settings, and presidents can turn the chapter's AI features on or off from Chapter settings.",
      "The bar at the bottom folds into one row while you scroll down a tab, with Ask Frapp beside your current tab, and comes back as you scroll up.",
      "On iPhone, a message sent just as autocorrect was fixing a word no longer comes back into the box with the fix applied.",
      "Documents, the Directory and Tasks switch between list and grid with one button in the top corner.",
      "The + menu has one New minutes option again: it starts the minutes, or records the meeting from the same sheet.",
      "Recording a meeting is now one screen: tap Record, pause and stop with two buttons at the bottom, watch it upload and transcribe, then read the draft, your notes and the transcript in place, and play the recording back until the minutes are posted.",
      "A Calendar row at the bottom of your Activity list opens the chapter's whole month.",
      "Activity now opens on a strip of the next seven days, where coloured dots show which days have events, tasks or polls due, and tapping a day takes you to it.",
      "In Ask Frapp, what you send now shows right away just above the box with the keyboard up, the newest words stay in view as the keyboard opens and closes, and dragging the conversation puts the keyboard away.",
      "An event's host checks themselves in with one tap, a member at an event with no code on screen checks in with one tap too, and Scan code is the button wherever a code is needed.",
      "Messages now has its own tab, with a count of unread conversations, and the calendar opens from the Calendar row on Activity as one month you can tap into a day.",
    ],
  },
  {
    date: "2026-11-16",
    title: "New in this update",
    changes: [
      "Excuses on an event now sit on one tidy line each, and you can edit yours after sending it.",
      "Cards Ask Frapp proposes have Edit, so you can change an event's time, attendance, notes or repeat in the event form before it is added, and an event you ask for every week now comes back as a repeating series.",
      "Finished events, tasks and polls now leave Activity for one Archive at the foot of the page, laid out like Activity, so you can still open anything that's over.",
      "Cards from Ask are easier to read, name what they will do on the button, stay on screen greyed out once done, and copy an event's points from a matching event type or ask you for them instead of guessing.",
      "Ask Frapp now knows when a message was an announcement and who posted it, and weighs it that way when it answers.",
      "A message deleted after it was sent no longer lingers as the last line under a conversation in your messages list.",
      "Officers can now only invite people into roles ranked below their own, and an invite stops working if the person who sent it can no longer give that role.",
      "What's new now shows in bold the lines that came with your latest update, so on a busy day you can spot what just arrived.",
      "Tapping a chat notification now opens the conversation right at the message it's about.",
      "Drafted minutes from long meetings now catch every decision and action item, with a fuller summary.",
      "Posting minutes no longer asks if you're sure.",
    ],
    web: [
      "Tasks now groups your own tasks as Today, This week and Later, and officers can switch between My tasks and All tasks, group the chapter's tasks by person, and filter them by assignee, status and due date.",
      "Officers can now add an agenda to any event and check items off during the meeting, and attach links or Chapter Files documents, all right on the event, where everyone invited can read them.",
      "Officers can connect the chapter's Google Drive folder to Documents, and every file in it shows up for the chapter and stays in sync.",
      "Several people can take notes on the same meeting, and the minutes draft reads everyone's notes and the recording, shows whose line each item came from, and lists where the notes disagreed.",
      "A new document's effective date starts on Today, so you only touch it when the file took effect on another day.",
      "Bulk backwork uploads now save as drafts only you can see, so you can fix a whole batch in one table and publish it when it's right.",
      "Whoever made an event sees a Start minutes card in the sidebar while it is on.",
      "Starting minutes asks one thing at a time, picks the meeting that is on now for you, and only needs a day for a meeting that was never on the calendar.",
      "You can choose which tiers, roles or groups can see a Documents folder or a single file, and a lock marks the ones not everyone can see.",
      "Bulk-uploaded backwork drafts now fill in their course, professor, term and type from the file's redacted pages, marked AI so you can check them before you publish.",
      "Bulk upload now boxes the Name and ID lines, email addresses, ID numbers and members' names it finds on each PDF before you look, so you check the boxes instead of drawing them all.",
      "Minutes save as you type, keep the meeting's name and Post pinned at the top, let you answer the draft's open questions right above the minutes, and let officers mark who was there when nobody checked in.",
      'Bulk upload can save a whole folder at once: "Save all the rest" boxes each PDF where it found names and IDs and saves it as a private draft. Each one waits in the table for you to check its pages, add any box it missed, and only then is filled in by Frapp AI or published.',
    ],
    phone: [
      "The Calendar has its own + at the top for adding an event from any view, and on the Calendar it starts on the day you've picked, today or later.",
      "Tasks now groups your tasks as Today, This week and Later, with anything overdue at the top of Today.",
      "Dragging a sheet by its handle while its list was scrolled no longer crashes the app.",
      "When someone deletes a message you got a notification for, the notification leaves your phone's list right away if the app is open, or when you next open that conversation.",
      "Upload PDFs and Word, Excel and PowerPoint files to Documents, from Files, iCloud Drive or Google Drive, not just photos.",
      "A task's Mark done or Send back, or meeting notes, reopened while still sending now shows what you sent and waits for it, instead of opening blank.",
      "Tapping a document now opens your phone's share sheet, where you can save it to Files or open it in an app that reads it.",
      "In a chat, Members, a member's profile, Pinned and Saved, and the + menu and its forms open again after you leave a chat or switch channels, instead of sometimes showing nothing.",
      "Officers can now build an event's agenda, check items off during the meeting, and attach links or Chapter Files documents right on the event, where everyone invited can read them and its notes.",
      "You can take notes on someone else's meeting from its event, and the minutes draft reads everyone's notes and the recording and lists where they disagreed.",
      "Search has its own button on Chat home for everyone, with your recent searches, and Ask Frapp is now just for asking.",
      "Threads moved from the top of Chat home into the first row of your channel list, with the same count of new replies.",
      "When you upload a document, you can choose which tiers, roles or groups can see it, and a lock marks the folders and files not everyone can see.",
    ],
  },
  {
    date: "2026-11-15",
    title: "New in this update",
    changes: [
      "Activity now shows how many have voted on a poll you posted, and how many have checked in to an event you made once check-in opens.",
      "You can sort your channel list by most recent activity or A to Z from the filter button, and your choice follows you between your phone and the web.",
      "You can now schedule a reply inside a thread, the same way you schedule a message in the channel, and see that thread's scheduled replies from the line above its reply box.",
      "Officers can set aside roles for things outside chapter business, like intramurals or a study group, and you can add yourself to them and get their channels in Chat.",
      "Signing in for the first time no longer stops you with a warning about a new account; if you're already in a chapter and signed in with the wrong account, a small link on the join screen lets you switch.",
      'Task reminders now arrive around 9 in the morning where you are, and "due today" follows your own calendar.',
      "Every Sunday morning a notification sums up your last week, and you can turn it off with Weekly recap in notification settings.",
      "Officers can post a role picker in any channel, so members tap to join or leave interest roles like intramurals.",
      "A chapter you start can plan events, hand out tasks and give points right away.",
      "When Ask Frapp runs into a problem on its end, you can now try your question again right there instead of being told to come back later.",
      "When a dues payment fails after you've paid, the app now tells you your payment didn't go through, instead of waiting on a confirmation that won't come, so you can pay again.",
      "A member's profile no longer lists a stack of empty chapter details under More details; only the ones that are filled in show.",
    ],
    web: [
      "Clicking a name in chat opens a small profile card beside it, and the members list opens right under its button when the window is narrow.",
      "Joining with an invite emailed to you no longer shows a second Join under it, with the Terms box above the invite, and the welcome tour no longer leaves chapter setup open behind it or closes on a stray click.",
      "Signing in with an email you were invited at now takes you to your invite, instead of chapter setup.",
      "The first-run tour now walks you through the real Chat screen, lighting up each part as it explains it, and picks up where you left off if you step away.",
      "When member names or your account can't load on Tasks, Service hours or Points, the page now says what's missing with a Try again button, and the error page offers Reload when a new version shipped while your tab was open.",
    ],
    phone: [
      "Send invite now works on the first tap while the keyboard is open.",
      "Officers can approve or decline an excuse straight from its notification.",
      "Edits to an event or a task are still there when you come back to them, unless you cancel or save.",
      "Chapter accent, Chat background and Schedule message no longer stop opening after you swipe one away while it's still saving.",
      "Meeting notes you haven't drafted yet, and what you typed to mark a task done or send one back, are still there when you come back, unless you cancel or send.",
      "Search results in Ask Frapp now sit above the message box instead of running under it.",
      "Officers can turn on Non-chapter business from a role's page in Chapter settings, so members can add that role themselves.",
      "Sheets show their loading placeholders while a member or thread list loads, instead of a blank area.",
    ],
  },
  {
    date: "2026-11-14",
    title: "New in this update",
    changes: [
      "A Threads button at the top of Chat lists every thread you started, replied in or were mentioned in, across channels, with new replies marked; tap one to open it.",
      "You can add your birthday to your profile, with the year optional and never shown, and choose whether your chapter sees it.",
      "Birthdays members share now show on the events calendar, with a Birthdays switch to hide them.",
      "An officer can pick a channel where Frapp wishes members a happy birthday on the day, for members who share their birthday.",
      "Snooze what's waiting on you on Activity until later today, tomorrow, the weekend or next week: from a row's ⋯ menu on the web, or a long press on your phone. It comes back when you picked.",
      "Activity starts each week with a short recap of the last one: the events you went to, the tasks you finished, your points, and your service and study hours.",
      "Opening the app is faster, and it no longer slows to a crawl when lots of people open it at once.",
      'A GIF now shows as "GIF" in your conversation list and saved messages, you can send GIFs in message threads, and GIFs stay still until you play them if your device is set to reduce motion.',
      "You can ask Frapp to remind you about a chat message later, and the reminder shows up on your Activity page until you mark it done.",
      "A scheduled message can now carry the photos or files you staged and a reply to another message, and each one in your scheduled list says what it carries.",
    ],
    web: [
      "Schedule a message to send later: open the arrow beside Send, pick a time, and see, edit or send your scheduled messages from the line above the composer.",
      "Open a message's More menu and pick Forward to send it to another channel or a direct message, with a note of your own if you like.",
    ],
    phone: [
      "Schedule a message to send later: hold Send, pick a time, and see, edit or send your scheduled messages from the line above the composer.",
      "Typing @ in a forwarded message's note now lets you pick who to mention, as it does when you post.",
      "The month calendar writes each day's events in its square, so you can see what's on without tapping each day.",
    ],
  },
  {
    date: "2026-11-13",
    title: "New in this update",
    changes: [
      "Ask Frapp now keeps the conversation going, so a follow-up question picks up where the last one left off.",
      "Asking Frapp to do something happens in the same box as asking it a question, with no Ask and Do tabs to switch between.",
      "Moving a repeating event to a new time keeps the excuses members already sent, and anyone whose meeting is no longer on the calendar gets a note to send theirs again.",
      "A task with no points and nothing to prove counts as done as soon as you mark it done.",
      "When someone submits a task you gave them, the notification says who submitted what, and tapping it opens a review with their proof up front. With several waiting, Confirm moves on to the next.",
      "Can't make it is now on a required event's chat card too, and opens the event with your excuse ready to write.",
      "Mandatory now shows only on the events that need you, as a quiet label instead of a red badge.",
      "A sign-up sheet, headcount or form you haven't answered yet now shows under Needs you on Activity until you answer it or it closes, and tapping it takes you straight to it in chat.",
      "Events and the Directory now say the same thing on the web and on your phone when a list is empty, a search finds nobody, or something fails to load, and points read the same everywhere.",
      "Chat cards are one width and check you in the same way on the web and your phone, a muted channel's mark sits right after its name, and pinned messages show a pin on both.",
      "Ask Frapp opens with questions about your own account, like your next event or your open tasks, instead of the same three examples for everyone.",
      "Weekly and monthly repeating events set up or changed from now on keep the same time of day when the clocks change for daylight saving.",
      "While Ask Frapp works, it now says what it is really doing, like which records it is reading and how many sources it found.",
      "A pinned message's pin now fills in, so it's easy to spot.",
      "A muted channel stays quiet in the channel list: its new messages no longer light a folded section's heading or keep it under Unread only, unless one mentions you. Direct messages still show.",
      "When something you save doesn't go through because the connection dropped or our server hiccuped, the error now offers Try again.",
      "You can check in to an event right from its row in Activity, on the web for events that don't need your location and on your phone for any event.",
      "Frapp AI now introduces itself once with what it can do, and one switch in Settings turns it on or off.",
      "Deleting a role no longer locks out the people who held it, since anyone left without a role keeps the chapter's everyday access.",
      "A form opened while you're offline, or when it can't reach the server, now says its answers may not be the newest.",
      "Officers can only invite people into roles at or below their own, and the invite list shows only the invites they could have sent.",
      "Notifications now show one row per conversation with how many messages it holds, and an Unread switch hides what you've already read.",
      "If your chapter has Ask Frapp on, type @Frapp and a question in any channel to ask it right there: nothing is posted and only you see the answer.",
      "Your own message now lights up for you when it mentions you, such as your own @here or @everyone.",
      "A forwarded message shows up as a card marked Forwarded, with who wrote it and when.",
      'Ask Frapp now knows who is asking, so "me" and "my" mean you, and its answers are shorter and in its own words.',
      "An answer from @Frapp in a channel can be posted for everyone there with Post for everyone here, after Frapp tells you which of its sources not everyone can open.",
      "A forward you saved with no comment now shows what was forwarded in Saved messages.",
      "On a required event, Can't make it is now a quiet link instead of a big button, on the event page and on its chat card.",
    ],
    web: [
      "The Documents grid now shows a preview of each photo and the first page of each PDF, and the Documents and Directory grids fit more, smaller tiles on a row.",
      "In Direct messages, a search box at the top finds your conversation with someone by name, or lets you start one with anyone you haven't messaged, and the New message pencil opens it too.",
      "Service hours now opens on your own approved and pending hours and your full log, with a chapter leaderboard you can switch between this semester and all time.",
      "Officers can ask for a photo or a link as proof on a task, add up to six photos, and say what needs to change when they send a task back.",
      "When you upload a document, the Type choices are now your chapter's own list, and officers who manage documents can rename, add or remove types with Edit types.",
      "Officers can import a whole folder into Documents: Frapp suggests a folder, type and title for each file, sets aside copies and files it can't take, and imports them all once you've checked.",
      "You can now post a form in chat from the + menu, with short answer, paragraph, multiple choice, checkbox, dropdown and yes or no questions. Your answers aren't posted in the chat, and you can change them until the form closes.",
      "Pinning a channel or saving a message now fills in its pin or ribbon, so it's clear which ones are on.",
      "If an email sign-in link opens a brand-new account instead of the one you already have, you're now told so and can sign out in one step.",
      "When you post a form, Responses on its card shows a summary of the answers, each person's answers and who hasn't answered yet, and you can export them; a sign-up sheet's creator can export who signed up for what.",
      "Activity now opens with the same week ring as the phone app: how much of your week is done, your next thing to do, and the rest listed by day.",
      "Ask Frapp now lives in the chat box next to GIF, and the conversation opens over your chat instead of in a side panel.",
      "The Events calendar has Week and Day views beside Month, with each event drawn at its time and as long as it lasts, and Frapp remembers which one you use.",
      "Leaving a page halfway through a new event, a document upload or new minutes keeps what you typed, and the form picks up where you left off.",
      "While an officer's check-in screen is up, an event's chat card, page and Activity row say to point your phone's camera at the code instead of offering a Check in that can't work.",
      "Invites, new channels, backwork uploads, pledge class members, study zones and folder imports also keep what you typed when you leave, and pick up where you left off.",
      "You can clear a notification with the x that shows when you hover over it.",
      "After you link or unlink your Discord account, an open chat now shows your imported messages under the right name without a reload.",
      "The search field at the top now asks Frapp too: type a question, press Enter, and the answer opens right there, from any page.",
    ],
    phone: [
      "Messages has a search box that finds your conversation with someone by name, or lets you start one with anyone you haven't messaged, and the pencil takes you straight to it.",
      "The rows on the You tab lead with coloured icons, Up next on Chat home is a card you can read at a glance, and the buttons at the top of each screen look like buttons.",
      "Cards and lists are a shade darker, so they sit more quietly on the black behind them.",
      "Chat home shows you the swipe to Messages the first time you rest on it, and the screen now gives under your finger as you swipe.",
      "Tasks can now carry photos, you can mark a task done with a photo or a link as proof, and officers can see that proof and say what needs to change when they send a task back.",
      "Private channels now show a lock in your channel list, so you can tell which ones not everyone can see.",
      "A muted channel's mark is now a crossed-out speaker, the same as on the web, so it no longer looks like the notifications bell.",
      "You can now post a form in chat from the + menu and answer it on its own page, where your answers stay private and can be changed until the form closes.",
      "The + beside the tab bar now lays its shortcuts out three to a row, and you can keep up to nine of them.",
      "Check in by pointing your phone's camera at the code on the officer's screen, and Frapp asks for your location right there if it needs it.",
      "Activity now opens with one ring that shows how much of your week is done, your next thing to do under it, and the rest listed by day.",
      "When you post a form, Responses on its card shows a summary of the answers, each person's answers and who hasn't answered yet, and you can export them as a spreadsheet; a sign-up sheet's creator can export who signed up for what.",
      "Ask Frapp has its own bar above the tabs on every tab, and it opens full screen.",
      "Signing in with an email or a Google or Apple account that has no Frapp account yet now says it made a new one, with Sign out a tap away so you can use the way you joined.",
      "The Calendar has 3 days and Day views beside Month, with each event drawn at its time and as long as it lasts, and Frapp remembers which one you use.",
      "Opening a form while you're offline no longer leaves its questions locked.",
      "Activity can now show a short note from Frapp about one of your tasks, with a suggested place to start, when your chapter has Ask on.",
      "Long-press a message to pin it for the channel or save it for yourself, and find both under Pinned messages and Saved messages in the channel's menu.",
      "Events in the Calendar list now look like they do on Activity, with an arrow that shows each one opens, and the buttons beside each section name on the chat list line up.",
      "New task, Log service hours and Upload document keep what you typed when you go back, and open on it next time.",
      "Copy message link on a message's long-press gives you a link to that message. It opens on the web, and in the app when you tap it in a Frapp message.",
      "You can clear a notification by pressing and holding it.",
      "Long-press a message and choose Mark unread to come back to it later: the channel shows as unread from that message on.",
      "Long-press a message and tap Forward to send it to another channel or a direct message, with a note of your own if you like.",
      "On Android, pointing your camera at a check-in code now opens Frapp straight to the check-in, the way it already did on iPhone.",
      "You can also check in without leaving Frapp: tap Scan code on the event and point it at the officer's code.",
      "The Ask Frapp bar searches too: type a few letters to jump to a channel, member, message or event, or send a question as before.",
    ],
  },
  {
    date: "2026-11-12",
    title: "New in this update",
    changes: [
      "In Documents, a starred or pinned file or folder now shows a filled-in star or pin.",
      "A sticker or picture your keyboard couldn't add no longer leaves a broken box in your messages and notifications.",
      "Notifications now show who each one is from, with their picture and their name in colour, mark a mention of you with a gold @, and group by Today and Earlier on the web.",
      "Activity now has a Needs you filter, and remembers the filter you last picked.",
      "Activity now marks what's new to you with a dot until you open it.",
      "Officers who manage channels can now close any poll, and you can still close a poll you started after your role changes.",
      "Panels, cards and menus now stand apart from each other, so screens are easier to read at a glance.",
      "When someone sends several messages in a row and mentions you after you've been told about the first few, you now get a notification for that mention instead of missing it.",
      "Officers can now set a photo as the chapter's chat background even when the chapter has no #general channel.",
      'Activity rows now show the face of who sent them, and anything closing within a day says how long is left, like "closes in 2 hours".',
      "Deleting a chat message now also removes it from everyone's notifications, and editing one updates the text there.",
      "Officers can fix a member's name or graduation year from the menu on their profile.",
      "Profiles read like a contact card now: add your phone number and members can call or text you from your profile, and a chapter's extra fields sit under More details.",
      "When you make an event, Who's coming now lists every role with Required, Optional or Not invited beside it and says the whole plan in one line, and on your phone it closes with Done back to your event.",
      "Text boxes, dropdowns, switches and outlined buttons now have a clearer edge, so they are easier to spot.",
      "Every member can now add events to the chapter calendar and upload backwork, while making an event required or worth points stays with the officers who manage events.",
      'Chat names someone who just joined as soon as they start typing or posting, instead of "Member" and a code, and the typing line never says "Someone".',
      "Event and task cards in chat now say when the same way on the web and your phone, and a task in progress or done shows its own colour instead of your chapter's.",
      "Approved service hours now show how many points they earned, like 3 points, instead of only saying points were awarded.",
      "You can now post a sign-up sheet in chat from the + menu, with named slots and a limit on each, and everyone sees who signed up for what.",
      "The Directory can now show members as a grid of faces as well as a list, and it remembers which one you picked.",
      "The Member role is now Everyone, which nobody has to assign, and officers can ping the whole chapter with @everyone.",
      "Repeating events can now meet on more than one day a week, every few weeks, or on a set weekday of the month, and end on a date or after a number of meetings.",
      "Documents can now show your files as a grid of tiles as well as a list, and it remembers which one you picked.",
      "Officers can now write up meeting minutes from an event, and members are told when they're posted.",
      "Your points total and the leaderboard now update right after you check in, have service hours approved, or finish a study session, and on your phone the chat event card shows when you are already checked in.",
      "Officers can now edit a task from its card in chat and in Activity, not only from the Tasks page.",
      "Taking back a reaction now sticks, so it no longer comes back after you reload.",
      "Tasks can now show as a list or as a grid of cards, and it remembers which one you picked.",
      "You can now put your chapter's events and your tasks on Apple Calendar, Google Calendar or Outlook from the Events page, and they stay up to date.",
      "Sign-up sheets in chat now read like a poll, with one tap per slot, a bar showing how full it is, and who took it named underneath.",
      "Activity now opens with how your semester is going: your points and rank, the required events you made, your service hours, and this week's study time.",
      "Officers can now type @here in chat to notify only the people in a channel who are online right now.",
      "When an officer shows the check-in code from their phone, you check in by scanning it from within about 100 yards, and the event card's Check in button asks you to scan instead.",
      "Officers can set goals for points, service hours and study hours in Chapter settings, for everyone or per role, and each member sees a bar toward theirs on Activity and Study hours.",
      "What's new now lists what changed on the web and on your phone under their own Web and Mobile headings.",
      "The emoji picker on the web opens faster, and on both the web and your phone it starts with the emoji you used last.",
      "A sign-up sheet in chat can now be a quick headcount, where people answer Going or Can't make it and add a short note, and any sign-up can end at a set time or be closed early by whoever posted it, on the web and on your phone.",
      "If a required event clashes with something, tap Can't make it on the event to send an excuse, and whoever runs it can approve or decline it right there.",
      "Officers can now make groups like Third floor or Live-ins on the web, and anyone can @mention a group or a tier to reach everyone in it.",
      "Study sessions on your phone have a focus timer (25 minutes on, a short break) and a switch to keep the screen on while you study.",
      "Study hours on your phone now says how far you are from each study zone before you start, and picks the one you're in.",
      "You can now send GIFs in chat: click GIF beside the emoji button on the web, or tap GIF in the + menu on your phone.",
    ],
    web: [
      "Officers can now confirm a finished task or approve service hours straight from its row on the Activity page.",
      "Closing the slash command list with Escape no longer leaves a stray slash behind that posts as a message.",
      "A task, service hours or points you add from chat now show up right away on the Tasks, Service and Points pages.",
      "Direct messages now list your newest conversation first with its last line, and a New message button starts one from the Directory.",
      "Direct messages have their own place: open them from the new row under Chat, with a count of unread conversations, and the Channels list keeps just the chapter's channels.",
      "A thread's card now shows the latest reply, with who sent it.",
      "A thread opens beside the chat on a wide screen, so you can keep reading and writing in the channel while you reply.",
      "A Backwork download now saves the file under its own name, and a Documents or Backwork file with brackets or an ampersand in its name keeps that name when saved.",
      "In Documents, an older photo saved without its file type now opens in the viewer, the way the File type filter already sorts it.",
      "Officers can start a new channel from the + beside a category in the chat list, and deleting a channel now asks you to type its name first.",
      "Officers now set permissions by tier in Chapter settings, flipping switches grouped by feature instead of working through one big grid.",
      "Date fields no longer ask for the year: type a day like Friday or November 14, or click to pick one from a calendar.",
      "A role inside a tier can now follow its tier or be switched on or off on its own, and officers can view Frapp as any role before handing it out.",
      "A Backwork department code typed in any case, like math for MATH, now files the upload under the department you already have.",
      "Settings now lets you set chat to Mentions and DMs only for the whole chapter, and a channel's notification menu shows which level is your default.",
      "An Add a time button under a task's due date now sets the time it's due, and an × takes it off.",
      "Officers now draw study zones on a map, as a circle around a building or a traced outline, right inside Chapter settings.",
      "Chat admin, Discord import and Reports now open right inside Chapter settings, so you never lose your place.",
      "A message you send now always shows up at the bottom of the chat, and a down arrow takes you back to the newest messages after you scroll up.",
      "A member's profile and Invite members now open right inside the Directory instead of sliding over the whole screen.",
      "When you start minutes for a meeting that isn't on the calendar, you can type the day it met in words, like yesterday or Nov 4.",
      "Study zones list as one plain line each, saying what a session there earns, with Turn off and Delete in a menu.",
      "Changing or deleting a repeating event now asks whether you mean just that one or every upcoming one, as it already does on your phone.",
      "Upload document and New minutes now open right inside Documents and Meetings instead of sliding over the whole screen.",
      "An Activity item, a pledge class's member list and Create a channel in Chat admin now open right inside their page instead of sliding over the whole screen.",
      "Your profile now shows your points, service hours, pledge class and number, as it does on your phone.",
      "Upload and Clean up professors and departments in Backwork now open right inside the page instead of sliding over the whole screen.",
      "The study zone map now shows buildings, streets and building names clearly, so you can find the right building without squinting.",
      "Notifications now open as a list under the bell instead of a panel sliding over the whole screen.",
      "Tasks can now carry a photo of the job, the person doing it can add a photo when they mark it done, and an officer can require one before it counts.",
    ],
    phone: [
      "Officers who manage roles can now set a member's pledge class and number from their profile.",
      "On Android, opening the app no longer clears your unread notifications from your phone's notification shade, and on both phones a notification you've read in the app now leaves the shade.",
      "Swipe left on Chat to open your messages, or keep using the button at the top right.",
      "A message with a thread now shows a card with who replied, how many replies are new to you, and the latest reply.",
      "You can now confirm a finished task or approve service hours straight from its Activity row, without opening it first.",
      "Messages inside a thread now show their reactions, polls and other cards, and a long-press lets you react, edit or delete there.",
      "Channels with new messages usually open with their messages already there, and swiping back no longer shows a pale strip at the edge of the screen.",
      "A sign-in that doesn't work now says why in plain words, and an email you never confirmed gets a button to send the confirmation again.",
      'An open thread\'s header now shows the message it started from and who wrote it, instead of just "Thread".',
      "Officers can now start a new channel from the + beside a heading in Chat, edit a channel from its long-press menu, and drag channels into order on the new Arrange channels screen.",
      "Tap any line of your profile to change it.",
      "Officers can now change what each tier and role can do from More, Chapter settings, which also holds the chapter accent and chat background.",
      "Officers can now choose who can see and post in a channel, and move whole categories.",
      "Swiping to Messages from Chat no longer also opens the channel your finger started on.",
      "Activity is now its own tab, Events is now called Calendar, and your task board opens from Activity.",
      "A message you send no longer sometimes stays in the box afterward, ready to be sent twice.",
      "The Directory now shows each member's status and custom status line, and its search has a search icon.",
      "Your profile, status and settings now live together on a You tab with your photo, and the notifications bell is back beside Messages.",
      "Coming back to the app after a while no longer fills your screens with sign-in errors: what was already loaded stays put while the app quietly refreshes your sign-in.",
    ],
  },
  {
    date: "2026-11-11",
    title:
      "Activity, polls with more than one choice, and a Settings page of your own",
    changes: [
      "A new Activity page, on the web and on your phone, gathers what's waiting on you in one place: polls to vote on, tasks to finish or confirm, hours to approve, and events you can check in to, with your next two weeks of events and what you made below.",
      "Sign-up forms, sheets, and booking links posted in chat show up in Activity too, where you can mark one done or hide it, and on the web officers can leave a channel out of Activity.",
      "A poll can now allow more than one choice.",
      "On the web, your own settings, like quiet hours, notifications, and how chat looks, have their own Settings page on your account menu, and the chapter's settings are now called Chapter settings.",
      "The Directory sorts by order number and filters by pledge class, on the web and on your phone, where profiles now show a member's class and you can also filter by role, graduation year, and status.",
      "You're now notified when someone replies to one of your messages, and officers who are told when someone joins the chapter can now turn that notification off.",
      "On your phone, you can set chat to Mentions and DMs only for the whole chapter at once, see who's online and their status in a channel's member list and on profiles, and open a thread straight from its reply notification.",
      "On the web you can paste an image straight into a message, on Android the message box now sits right on top of the keyboard, and on your phone Events shows a repeating event as one row, lists the next two weeks by day, and remembers whether you last used the list or the calendar.",
      "On the web, creating, editing, or opening an event now happens right in the Events page beside chat, so you can keep reading the conversation while you fill it in.",
      "Events now have types like Chapter meeting, Philanthropy, and Social, and picking one fills in its points and whether everyone has to come.",
      "New photos in chat now hold their place while they load, so the messages around them stay put.",
      "The calendar now shows your tasks on their due dates, and the tasks you've handed out with how many are done.",
      "On your phone, a message being deleted no longer stops the long-press menu or the emoji picker from opening for the rest of that chat.",
      "Activity now lists only polls that are still open, keeps closed ones under Archived polls, and no longer lists the files you uploaded, which are still in Documents and Backwork.",
      "On the web, officers can choose which tiers and roles can see each channel and which can post in it, and a channel follows its category's choice until you change it.",
      "On the web, chat open beside another page has its own X to close it, the same as the page beside it.",
      "In Documents you can now filter to pinned or starred files, together with search and the other filters, on the web and on your phone.",
      "A flag on a message, like Important or FYI, now sits on the same line as the sender's name and time, on the web and on your phone.",
      "On the web, the polls, events, tasks, service hours and points you start from the + beside the message box now open right in that card above it, and anything you typed is kept if you click away.",
      "Officers can now edit a task after it's made: its title, who it's for, when it's due and its points, plus adding or removing its subtasks.",
      "Tasks can now be due at a time of day, like Friday at 5 PM, and can carry a checklist of steps the assignee ticks off as they go.",
      "On the web, a message with a thread now shows a card with who replied, how many replies are new to you, and a line joining it to the message.",
      "On the web, officer-only entries like Chapter settings no longer flash in the sidebar for a moment after you reload.",
      "Mark a sent message Important, Funny, Hype and more, and a channel now shows a strip at the top until you've seen each Important message in it.",
      "Sign-up links in Activity now show the form's, sheet's, or booking page's own name, with what kind of link it is underneath, so they no longer all look alike.",
      "Officers can now only change roles ranked below their own and only hand out permissions they hold themselves, so nobody can promote themselves.",
      "Chat now says who is typing, clears it as soon as their message arrives, and no longer nudges the conversation up and down while people type.",
      "Editing a message on the web keeps its mentions as highlighted names, and typing @ while editing opens the same member list as a new message. On your phone, editing a message that ends in a mention no longer pops the member list open. On the web, pasted lines no longer gain blank lines between them, and typing ** or a dash at the start of a line sends exactly what you typed.",
      "Opening an invite link on your phone now offers to open it in the Frapp app, so you only sign in once.",
      "On your phone, the web dashboard now points you to the Frapp app, and you can close the suggestion for good.",
      "Removing someone from the chapter is now in the menu at the top of their profile instead of a big red button, and only officers who rank above them see it.",
    ],
  },
  {
    date: "2026-11-10",
    title: "Chat beside your tools, threads, and status on your phone",
    changes: [
      "You can now set your status from your phone too, not only on the web.",
      "On your phone, Documents search finds more and forgives typos, you can sort the list, and you can delete a file if your role allows it.",
      "Documents can be filtered by file type on your phone and on the web, and on your phone also by who added a file and when.",
      "A notification you read on one device is read on your others, and opening a page clears the notifications that point to it.",
      "On the web, chat search narrows down by who sent a message, where, when, and what it has in it, and long filters in the Directory, Backwork, and Documents can be searched.",
      "On the web, Points, Billing, and Reports export as CSV, Excel, or a copy ready to paste into Google Sheets, wherever your role lets you export.",
      "On the web, a task's due date takes just a month and a day with no year to set, and an event shows you your own check-in.",
      "Text across the app is brighter and easier to read, and on the web what's new now opens on its own once after an update.",
      "On the web, on a wide enough screen, chat now stays open beside Events, Tasks, Points, and your other pages: Chat in the menu opens or closes it, clicking the open page's name again closes that page, and you can drag the line between them to give either side more room.",
      "With chat and a page open side by side, the menu slims down to icons when space is tight, and Events, Tasks, Points, Documents, and Backwork rearrange to fit, with a simpler Events calendar that lists the day you pick under the month.",
      "Reply to a message in a thread, on the web and on your phone: Start thread opens one, the message shows how many replies it has, and Follow keeps you posted on new ones.",
      "Chat can show messages as bubbles, yours on the right and everyone else's on the left, and you can give any channel its own look on this device from its menu under Display.",
      "People without a profile photo now get colored initials, in their role's color when their role has one, and a color of their own otherwise.",
      "Mentioning someone whose name has a space, like a first and last name, now mentions and notifies them as written.",
      "If your role lets you close polls, a new poll can be set to stay open until you close it.",
      "On the web, Events has one Filter button, remembers whether you last used the list or the calendar, and shows a repeating event as one row.",
      "On the web, officers who manage roles can set up pledge classes in Settings and give each member a class and an order number.",
      "On your phone, a channel you have a chat notification for shows as unread as soon as you open the app, before the latest counts arrive.",
      "Chats can have a background, a built-in look or a photo, which officers with the right role set on the web for one channel or as the chapter's default, and you see it on your phone too.",
      "Whoever creates a channel, or an officer who manages channels, can make it Always formal when creating it on the web, or later from its menu under Display, and then everyone sees it in the Cozy layout and can't switch that channel to Compact or Bubbles.",
      "When you join a chapter, you now pick how chat looks, Cozy, Compact, or Bubbles, as part of setting up on the web or your phone, and you can change it anytime.",
    ],
  },
  {
    date: "2026-11-09",
    title: "Easier check-in, live unread counts, and what's new on your phone",
    changes: [
      "On your phone, what's new now opens on its own once after an update, so you don't have to go looking for it.",
      "Check-in opens 10 minutes before an event starts and then shows you're in, with your points, and hosts get Host check-in right on the event.",
      "Unread counts and your Messages list stay in step across your phone and computer, the app catches up the moment you come back to it, and reading a chat clears its notifications.",
      "You can post in the channels your chapter brought over from Discord, unless they were read-only there.",
      "Edit and Reply open the keyboard straight away, with room for a long message, and closing a sheet you opened from another sheet takes you back to the first.",
      "Handing over the presidency no longer locks the old president out, and changing roles asks first if it would take away someone's access.",
      "Only officers who can do something about it are pinged when someone new joins, and Add to calendar is gone until calendar sync arrives.",
      "On the web, an invite sent to your email shows up when you sign in, ready to join in one tap, and signing in with Google or Apple tells you if it just made a new account.",
      "On the web, Chat in the menu lights up as soon as a new message arrives, whatever page you're on, and getting back to your channel list is easier: a bigger back button, Esc, or your browser's Back.",
      "On your phone, the + beside the message box opens Photo, Poll, Event, Task, and Service hours, whichever of them your role allows, so you can start one from a chat.",
      "On the web, one + in the message box attaches a file or opens a form for a Poll, Event, Task, Service hours, or Points, whichever of them your role allows, with no command to type.",
      "Whoever started a poll in chat can close it early, and on the web polls now live only in chat, so the separate Polls page is gone.",
      "On the web, click someone's name, photo, or mention in a chat to open their profile.",
      "On the web, set a status from your account menu: Do Not Disturb, which also quiets your notifications, Invisible, or a short line of your own that others see by your name.",
      "On the web, a document opens full screen instead of downloading, and you can search, sort, and filter Documents by who added a file and when.",
      "On the web, a Backwork course can have a name and nicknames, so searching Calc 1 finds Calculus I.",
      "On your phone, officers who invite members can now do it by email, and an invite that was emailed to you is waiting when you sign in.",
      "A photo or file sent in chat now says so in its notification instead of arriving blank.",
      "On the web, opening a channel stays on the newest message while photos load, and whoever approves service hours sees how many points each entry will award.",
      "On the web, signing up tells you to check your email, a wrong password says so, and the join page takes you back to a chapter you're already in.",
      "Only Frapp posts in the chapter audit channel now, so it stays a clean record.",
    ],
  },
  {
    date: "2026-11-07",
    title: "Faster photos, a new message menu, and calmer notifications",
    changes: [
      "Photos send right away. Pick several at once, watch them go out, and they load faster the next time you scroll past.",
      "Press and hold a message for a new menu: react with any emoji, mention the person, copy the text, or report and block.",
      "Tap someone's name or photo in a chat to open their profile, and profile photos now show up across the app.",
      "Notifications from the same chat stack together and go away once you've read the chat.",
      "Unread counts are more accurate, and messages that mention you stand out. You can also @ a whole role.",
      "The chat home is cleaner: one line per channel, with direct messages one tap away.",
      "You can swipe back from any screen, and officers can edit or delete an event from their phone.",
      "New members get a short tour and are asked for their name and photo when they join.",
    ],
  },
]);

/**
 * Which version of an entry a phone has shown: its date and how many lines it
 * had, as `date#lines`. Lines appended later (a second release the same day)
 * make a newer version; rewording one doesn't.
 */
// Pictographic emoji, the product's "no emojis in the UI" rule.
const EMOJI = /\p{Extended_Pictographic}/u;
// Leaks members should never read: issue/PR numbers, versions, Signet.
const INTERNALS = /#\d|\bv?\d+\.\d+\.\d+\b|signet|\bPR\b|\bOTA\b|\bAPI\b/i;
// Screen ids from spec/ (s05). Lowercase only, so "S10" is left alone. Feature
// codes have no fixed form here to match, and an F-number pattern would refuse
// real key names such as Shift+F10, so they stay a rule for the writer.
const SCREEN_ID = /\bs\d{2}\b/;

/**
 * What's wrong with one line (or a title) by the writing rules a machine can
 * check, or `null`. The one copy of those rules: this file's spec runs it on
 * every entry, and `scripts/release-notes-fold.mjs` on every waiting line, so
 * a bad line fails in the PR that adds it. frapp.live/changelog renders these,
 * and landing copy takes no em dashes (spec/ui/landing/README.md § Marketing
 * copy rules).
 */
export function releaseNoteLineProblem(line: string): string | null {
  if (line.trim() === "") return "is empty";
  if (/[\r\n]/.test(line.trim()))
    return "has more than one line; write one sentence";
  if (EMOJI.test(line)) return "has an emoji";
  if (INTERNALS.test(line))
    return "names an issue number, a version or an internal term";
  if (SCREEN_ID.test(line)) return "names a screen id";
  if (line.includes("\u2014")) return "has an em dash";
  return null;
}

export function releaseNoteVersion(note: ReleaseNote): string {
  return `${note.date}#${releaseNoteLineCount(note)}`;
}

export interface ReleaseNoteVersion {
  readonly date: string;
  readonly lines: number;
}

/** A stored {@link releaseNoteVersion}, read back. An unreadable count is 0. */
export function parseReleaseNoteVersion(version: string): ReleaseNoteVersion {
  const [date = "", lines = ""] = version.split("#");
  const count = Number.parseInt(lines, 10);
  return { date, lines: Number.isFinite(count) ? count : 0 };
}

/**
 * Whether `candidate` is news to someone who has seen `seen`: a later day, or
 * the same day with more lines.
 */
export function isNewerReleaseNoteVersion(
  candidate: ReleaseNoteVersion,
  seen: ReleaseNoteVersion,
): boolean {
  return (
    candidate.date > seen.date ||
    (candidate.date === seen.date && candidate.lines > seen.lines)
  );
}

/**
 * The shape of a stored {@link releaseNoteVersion}, for the API to refuse
 * anything else before it lands on the account.
 */
export const RELEASE_NOTE_VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}#\d{1,4}$/;

/**
 * Whether another of the member's devices has already shown the newest entry
 * (#4043): `accountSeen` is the version the account records, or `null` when
 * none does yet, or `undefined` when it couldn't be read (offline). Only a
 * known version at or past the newest entry counts; anything else leaves the
 * device to its own marker, which is how it worked before.
 *
 * A device whose own {@link decideWhatsNew} would open the notes checks this
 * first: when it holds, the notes stay closed and the device's What's new
 * entry carries a mark until it is opened there.
 */
export function accountHasSeenNewest(
  notes: readonly ReleaseNote[],
  accountSeen: string | null | undefined,
): boolean {
  const newest = notes[0];
  if (!newest || typeof accountSeen !== "string") return false;
  return !isLaterReleaseNoteVersion(releaseNoteVersion(newest), accountSeen);
}

/**
 * Whether the stored version `candidate` is news to someone who has seen
 * `seen` (`null`: nothing yet), by {@link isNewerReleaseNoteVersion}. The one
 * forward-only test behind the account's version (the API), the web's marker,
 * and {@link accountHasSeenNewest}.
 */
export function isLaterReleaseNoteVersion(
  candidate: string,
  seen: string | null,
): boolean {
  return (
    seen === null ||
    isNewerReleaseNoteVersion(
      parseReleaseNoteVersion(candidate),
      parseReleaseNoteVersion(seen),
    )
  );
}

export interface WhatsNewDecision {
  /** The entries to show, newest first; empty shows nothing. */
  readonly show: readonly ReleaseNote[];
  /** The version to store as seen, or `null` to leave the marker alone. */
  readonly record: string | null;
}

/**
 * Whether What's new opens by itself, and with which entries: the one rule
 * behind the phone's sheet (`apps/mobile/lib/whats-new.ts`) and the web
 * dashboard's dialog (`apps/web/lib/whats-new.ts`). Each surface keeps its own
 * marker and says what `welcomeDue` and `existingInstall` mean there.
 *
 * `notes` is {@link RELEASE_NOTES} (newest first); dates are `YYYY-MM-DD`, so
 * they compare as strings. `seen` is a stored {@link releaseNoteVersion}, or
 * `null` when this device has no marker.
 *
 * - A marker at or past the newest entry shows nothing and records nothing.
 *   That covers a rollback too, to an earlier day or to a shorter version of
 *   the same day's entry.
 * - `welcomeDue` (a new member's welcome card owns this visit), or no marker
 *   on a device or account that wasn't here before the newest entry
 *   (`existingInstall` false), records the newest entry without showing it:
 *   old news to them.
 * - No marker but `existingInstall` shows the newest entry only; what they
 *   saw before is unknown.
 * - Otherwise it shows every entry newer than the marker, and that day's
 *   entry itself when lines were added to it since.
 */
export function decideWhatsNew(input: {
  notes: readonly ReleaseNote[];
  seen: string | null;
  welcomeDue: boolean;
  existingInstall: boolean;
}): WhatsNewDecision {
  const { notes, seen, welcomeDue, existingInstall } = input;
  const newest = notes[0];
  if (!newest) return { show: [], record: null };
  const newestVersion = releaseNoteVersion(newest);
  const marker = seen === null ? null : parseReleaseNoteVersion(seen);
  const versionOf = (note: ReleaseNote) => ({
    date: note.date,
    lines: releaseNoteLineCount(note),
  });
  if (
    marker !== null &&
    !isNewerReleaseNoteVersion(versionOf(newest), marker)
  ) {
    return { show: [], record: null };
  }
  if (welcomeDue || (marker === null && !existingInstall)) {
    return { show: [], record: newestVersion };
  }
  const show =
    marker === null
      ? [newest]
      : notes.filter((note) =>
          isNewerReleaseNoteVersion(versionOf(note), marker),
        );
  return { show, record: newestVersion };
}

/**
 * What a device remembers to tell which lines came with the update it is
 * running (Paul, 2026-11-16: on a big day of changes, see what is new since
 * your last update). `date` and `lines` are the newest entry as the last
 * bundle it ran had it; `fresh` holds the lines that bundle brought that the
 * one before it didn't have. It is per device, like the What's new marker,
 * and kept apart from it: the marker moves once the notes are read, while
 * these lines stay marked until the next update brings more.
 */
export interface ReleaseNoteSnapshot {
  readonly date: string;
  readonly lines: readonly string[];
  readonly fresh: readonly string[];
}

function releaseNoteLines(note: ReleaseNote): string[] {
  return releaseNoteGroups(note).flatMap((group) => group.lines);
}

/**
 * The snapshot after this bundle starts, given the one stored (`null`: none,
 * or unreadable). Only an update that carries news by
 * {@link isNewerReleaseNoteVersion} sets new fresh lines: every line of an
 * entry dated after the stored one, and the stored day's lines it didn't
 * have. A bundle with the same count on the same day (a reword) refreshes the
 * remembered lines and keeps the fresh ones, under their new words; an
 * update that rewords a line and adds others can't tell the reword from an
 * addition, so it marks the reworded line too; anything older (a rollback, or a
 * tab still on an earlier deploy) changes nothing, so going forward again
 * doesn't mark lines twice. A device with no snapshot marks nothing: it
 * can't know what its last update had.
 */
export function nextReleaseNoteSnapshot(
  notes: readonly ReleaseNote[],
  stored: ReleaseNoteSnapshot | null,
): ReleaseNoteSnapshot | null {
  const newest = notes[0];
  if (!newest) return stored;
  const lines = releaseNoteLines(newest);
  if (stored === null) return { date: newest.date, lines, fresh: [] };
  const current = { date: newest.date, lines: lines.length };
  const seen = { date: stored.date, lines: stored.lines.length };
  if (isNewerReleaseNoteVersion(current, seen)) {
    const had = new Set(stored.lines);
    const fresh = notes.flatMap((note) => {
      if (note.date > stored.date) return releaseNoteLines(note);
      if (note.date === stored.date)
        return releaseNoteLines(note).filter((line) => !had.has(line));
      return [];
    });
    return { date: newest.date, lines, fresh };
  }
  if (current.date === seen.date && current.lines === seen.lines) {
    // A reword: a fresh line keeps its mark under its new words. The
    // reworded lines are paired in order, which a reword of one line (the
    // usual case) always gets right.
    const now = new Set(lines);
    const had = new Set(stored.lines);
    const removed = stored.lines.filter((line) => !now.has(line));
    const added = lines.filter((line) => !had.has(line));
    const wasFresh = new Set(stored.fresh);
    const fresh = stored.fresh.filter((line) => now.has(line));
    removed.forEach((line, i) => {
      const reworded = added[i];
      if (wasFresh.has(line) && reworded !== undefined) fresh.push(reworded);
    });
    return { ...stored, lines, fresh };
  }
  return stored;
}

/** A stored snapshot read back, or `null` for anything that isn't one. */
export function parseReleaseNoteSnapshot(
  raw: string | null,
): ReleaseNoteSnapshot | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { date, lines, fresh } = value as Record<string, unknown>;
    const strings = (list: unknown): list is string[] =>
      Array.isArray(list) && list.every((item) => typeof item === "string");
    if (typeof date !== "string" || !strings(lines) || !strings(fresh)) {
      return null;
    }
    return { date, lines, fresh };
  } catch {
    return null;
  }
}

/**
 * The lines of `note` to set apart as new with this update: the fresh ones,
 * but none when every line of the entry is fresh, because the whole entry is
 * then new and its date already says so. Setting all of it apart would mark
 * nothing.
 */
export function freshReleaseNoteLines(
  note: ReleaseNote,
  fresh: readonly string[],
): ReadonlySet<string> {
  if (fresh.length === 0) return new Set();
  const all = new Set(fresh);
  const lines = releaseNoteLines(note);
  const marked = lines.filter((line) => all.has(line));
  return marked.length === lines.length ? new Set() : new Set(marked);
}

/** The caption over an entry that sets lines apart, saying what bold means. */
export const FRESH_RELEASE_NOTE_CAPTION =
  "Lines in bold came with your latest update.";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * The zone an update's `date` is a day in: the team's, where members are. The
 * fold bot runs on CI's UTC clock, which dated a US evening's update tomorrow
 * (#6054), so it reads the day here instead, as does anything comparing a
 * moment with an entry's date.
 */
export const RELEASE_NOTE_TIME_ZONE = "America/New_York";

/** `at`'s calendar day in {@link RELEASE_NOTE_TIME_ZONE}, as `YYYY-MM-DD`. */
export function releaseNoteDay(at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: RELEASE_NOTE_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * `"2026-11-07"` → `"November 7, 2026"`. Written out per the product's date
 * rule (no "Nov 7"), and computed from the string itself so it reads the same
 * day in every time zone and on every JavaScript engine.
 */
export function formatReleaseNoteDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  if (!match || !month) return date;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/**
 * A plain-text block for a text message or group chat: the title, then one
 * dash line per change, the Web and Mobile ones under their subheadings
 * ({@link releaseNoteGroups}; `only` keeps just those places, as
 * {@link releaseNoteStoreText} keeps the phone's).
 */
export function releaseNoteText(
  note: ReleaseNote,
  only?: readonly ReleaseNotePlace[],
): string {
  const groups = releaseNoteGroups(note, only).flatMap((group) => [
    "",
    ...(group.label ? [group.label] : []),
    ...group.lines.map((change) => `- ${change}`),
  ]);
  return [
    `What's new in Frapp (${formatReleaseNoteDate(note.date)})`,
    "",
    note.title,
    ...groups,
  ].join("\n");
}

/** The places a phone tester can see: the lines for both and the Mobile ones. */
const PHONE_PLACES: readonly ReleaseNotePlace[] = ["everywhere", "phone"];

/**
 * The block for TestFlight's "What to Test" and Play's release notes, which
 * only phone testers read: {@link releaseNoteText} without the web-only
 * lines. With `limit` (Play takes 500 characters), as many whole lines as
 * fit, in the order the block lists them.
 */
export function releaseNoteStoreText(
  note: ReleaseNote,
  limit?: number,
): string {
  const full = releaseNoteText(note, PHONE_PLACES);
  if (limit === undefined || full.length <= limit) return full;
  let short: ReleaseNote = { ...note, changes: [], web: [], phone: [] };
  for (const group of releaseNoteGroups(note, PHONE_PLACES)) {
    const key = group.place === "phone" ? "phone" : "changes";
    for (const line of group.lines) {
      const next = { ...short, [key]: [...(short[key] ?? []), line] };
      if (releaseNoteText(next, PHONE_PLACES).length > limit) {
        return releaseNoteText(short, PHONE_PLACES);
      }
      short = next;
    }
  }
  return releaseNoteText(short, PHONE_PLACES);
}
