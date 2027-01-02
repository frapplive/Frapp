import { MINUTES_HEADINGS } from "./minutes-layout";

/**
 * A meeting with no minutes yet, on its event page in the new tree (cutover
 * 3B5, #7281; R15Meetings "A meeting with no minutes yet", R7Phones 7), and
 * writing them where they are read (#7288, #9147). Web and phone say the
 * same words.
 *
 * The legacy screens keep `MINUTES_REQUEST_COPY`'s Request minutes and
 * Requested: legacy is frozen, and the boards' words are the new tree's.
 */
const ONLY_YOU = "Only you";
/**
 * A draft isn't posted: members can't read it, but officers who edit
 * minutes can open it (`meetings.md` § Who can read minutes), so the words say
 * where it stands rather than "Only you can see it", which wasn't true (#7532).
 */
const NOT_POSTED_YET = "Draft";

export const MINUTES_NOT_YET_COPY = {
  heading: "Minutes",
  /**
   * The quiet line that opens the start card on an event nobody has started
   * minutes for (Paul, 2026-12-16: the card was "way too prominent").
   */
  takeNotes: "Take meeting notes",
  /** The event page's row, and the phone's draft bar's line under Draft. */
  notPosted: NOT_POSTED_YET,
  ask: "Ask for them",
  asked: "Asked",
  /** Named for a screen reader once the member asked. */
  askedLabel: "You asked for the minutes",
  /** Asked's hover word once the member asked. */
  askedWord: "Already asked",
  askFailed: "Couldn't ask for the minutes",
  /** The note-taker's start card. */
  notesPlaceholder: "Paste or type your notes from the meeting",
  notesLabel: "Your notes from the meeting",
  /** In place of the box when saved notes couldn't be read. */
  notesLoadFailed: "Your notes didn't load",
  /** Upload a transcript's hover word then. */
  notesNotLoaded: "Notes not loaded",
  draft: "Draft the minutes",
  /** A transcript a video call exported, drafted from (#8045 step 5; Paul, 2026-12-15).
   * "Meeting" went on 2026-12-22, so Own notes only fits beside it on a phone. */
  uploadTranscript: "Upload a transcript",
  record: "Record",
  /** The one-page editor, no recording (was "Write them by hand"; Paul, 2026-12-15). */
  byHand: "Own notes only",
  noteTakers: "Note-takers",
  /** "Only you", "You and Tess Vaughn", "You and 2 others". */
  noteTakersLine: (others: readonly string[]) =>
    others.length === 0
      ? ONLY_YOU
      : others.length === 1
        ? `You and ${others[0]}`
        : `You and ${others.length} others`,
  addNoteTaker: "Add a note-taker",
  addNoteTakerFailed: "Couldn't add them.",
  startFailed: "Couldn't start the minutes",
  /** The note-taker's own draft, written or drafted, not posted. */
  draftRow: NOT_POSTED_YET,
  /** Whose minutes, when their name isn't known yet: "Someone is drafting". */
  someone: "Someone",
  /** The start failed because someone else started these minutes first. */
  alreadyStarted:
    "Someone else started minutes for this meeting. You can ask for them once it ends.",
  open: "Open",
  /** A note-taker someone else added, on their own notes. */
  takingNotesFor: (author: string) => `Notes for ${author}'s minutes`,
  /** The row's place while its reads answer, for a screen reader. */
  loading: "Loading the minutes",
} as const;

/** The words of minutes being written, where they are read (#9147). */
export const MINUTES_PAGE_EDITOR_COPY = {
  /** Minutes this member may read but not change, opened by their address. */
  cantEdit: "You can't edit these minutes",
  cantEditBody:
    "Only whoever wrote them, or an officer who edits minutes, can change them.",
  /** The phone's bar, under Draft. */
  draftShort: "Draft",
  savedAt: (time: string) => `Saved at ${time}`,
  saving: "Saving…",
  notSaved: "Not saved",
  post: "Post minutes",
  /** The web header's, with room for one word. */
  postShort: "Post",
  posting: "Posting…",
  save: "Save",
  cancel: "Cancel",
  inShort: MINUTES_HEADINGS.inShort,
  addLine: "Add a line",
  inShortPlaceholder: "A line every member reads first",
  decided: MINUTES_HEADINGS.decided,
  addDecision: "Add a decision",
  decisionPlaceholder: "What was decided",
  removeDecision: (n: number) => `Remove decision ${n}`,
  tasks: MINUTES_HEADINGS.tasks,
  addTask: "Add a task",
  taskPlaceholder: "What needs doing",
  vote: "Vote count",
  /** A decision with no count, in its vote picker (others read `minutesVoteOutcome`). */
  noCount: "No count",
  tabled: MINUTES_HEADINGS.tabled,
  announcements: MINUTES_HEADINGS.announcements,
  discussion: MINUTES_HEADINGS.discussion,
  add: "Add",
  /** An empty section's Add, for a screen reader: "Add to Tabled". */
  addTo: (section: string) => `Add to ${section}`,
  tabledPlaceholder: "What was put off",
  removeTabled: (n: number) => `Remove tabled item ${n}`,
  announcementsPlaceholder: "One announcement a line",
  discussionPlaceholder: "What was talked about",
  linkFirst: "Link a meeting first",
  gone: "These minutes aren't here",
  goneBody: "They were deleted, or they aren't shared with you.",
  cantLoad: "Couldn't load the minutes",
  postedToast: "Minutes posted",
  savedToast: "Minutes saved",
} as const;

/**
 * Linking minutes to the meeting they are of, after the fact (#8302): the
 * pill where the date goes, its list, and its Add it to the calendar step.
 */
export const MINUTES_LINK_COPY = {
  link: "Link a meeting",
  none: "No recent meetings without minutes",
  add: "Add it to the calendar",
  back: "Back to the list",
  name: "Name",
  namePlaceholder: "Chapter meeting",
  nameNeeded: "Name the meeting first",
  day: "Day",
  time: "Time",
  starts: "Starts",
  to: "to",
  ends: "Ends",
  invited: "Invited",
  addAndLink: "Add and link",
  linked: (meeting: string) => `Linked to ${meeting}`,
  /** Someone started minutes on it since the list was read. */
  taken: (meeting: string) => `${meeting} already has minutes`,
  failed: "Couldn't link the meeting",
  /** The roles picked leave out whoever is writing the minutes. */
  leavesYouOut: "Invite one of your own roles too",
  undoFailed: "Couldn't undo the link",
} as const;

/**
 * Who reads a set of minutes, on its page (#7891, step B of #7889): the
 * Permissions pill and its list, Filed in, and the lock chip on posted minutes.
 */
export const MINUTES_READERS_COPY = {
  /** The pill and the heading of the list it opens. */
  permissions: "Permissions",
  filedIn: "Filed in",
  /** Before the chapter has a Minutes folder: the first post makes one. */
  minutesFolder: "Minutes",
  everyone: "Everyone in the chapter",
  /** A list naming only tiers the rank rule keeps, which name nobody else. */
  onlyOfficers: "Officers only",
  /** The line posted minutes end with, once it is known who can read them. */
  everyoneReads: "Everyone in the chapter can read it.",
  onlyOfficersRead: "Only officers can read it.",
  theyRead: (names: string) => `${names} can read it.`,
  /** The meeting invites only some of those the folder names. */
  someRead: (count: number) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? "member" : "members"} can read it.`,
  moreRoles: (first: string, more: number) =>
    `${first} and ${more} other roles`,
  removedGroup: "A removed role",
  folderLine: "On the folder's list",
  alwaysLine: "Always can read",
  addedLine: "Added for these minutes",
  notInvited: "Not invited",
  editFolder: "Edit folder",
  /** "38 can read: Actives, President, + New members". */
  canRead: (count: number, names: string) =>
    `${count.toLocaleString("en-US")} can read${names ? `: ${names}` : ""}`,
  /** The list's last row: "Minutes / Chapter Meeting: Actives, President". */
  folderList: (folder: string, names: string) => `${folder}: ${names}`,
  /** The same before there is a Minutes folder: the first post makes one. */
  newFolderList: (names: string) => `A new Minutes folder: ${names}`,
  /** Under the heading: the meeting's invite caps every row. */
  headingLine:
    "Only people the meeting invites can read these minutes. Tick a group to add it, for these minutes only.",
  /** Read-only for someone who can't change the list. */
  headingLineReadOnly:
    "Only people the meeting invites can read these minutes.",
  loading: "Loading permissions",
  cantLoad: "Permissions didn't load",
  cantSave: "Couldn't save permissions",
  retry: "Try again",
} as const;

// ── The bullet box (`BulletBox` in `@repo/ui`) ─────────────────────────

/** A bullet's marker as people type or paste it, taken off the line. */
const BULLET_MARK = /^\s*(?:[-*•·]|\d+[.)])\s+/u;

/**
 * A text section as the bullet box's lines: one bullet a line, markers taken
 * off, at least one (empty) line so there is always somewhere to type.
 */
export function bulletLinesOf(text: string): string[] {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.replace(BULLET_MARK, ""))
    .filter((line, index, all) => line.trim() !== "" || index < all.length - 1);
  const kept = lines.filter((line) => line.trim() !== "");
  return kept.length > 0 ? kept : [""];
}

/** The lines back as the section stores them: one a line, blank ones gone. */
export function bulletTextOf(lines: readonly string[]): string {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Enter at `caret` in line `index`: the line splits there and the rest
 * starts a new bullet under it. Answers the lines and where the caret goes.
 */
export function bulletSplit(
  lines: readonly string[],
  index: number,
  caret: number,
): { lines: string[]; focus: number; caret: number } {
  const line = lines[index] ?? "";
  const next = [...lines];
  next.splice(index, 1, line.slice(0, caret), line.slice(caret));
  return { lines: next, focus: index + 1, caret: 0 };
}

/**
 * Backspace at the start of line `index`: it joins the line above, the
 * caret where they meet. Null on the first line, which has nothing above.
 */
export function bulletJoinUp(
  lines: readonly string[],
  index: number,
): { lines: string[]; focus: number; caret: number } | null {
  if (index <= 0) return null;
  const above = lines[index - 1] ?? "";
  const next = [...lines];
  next.splice(index - 1, 2, above + (lines[index] ?? ""));
  return { lines: next, focus: index - 1, caret: above.length };
}
