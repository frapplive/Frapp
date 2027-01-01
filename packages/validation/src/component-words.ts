/**
 * The words the new Frapp's shared components show, on web and on the phone
 * (UI cutover Stage 1, #6445 and #6446; epic #6440). One home, so the same
 * moment reads the same on both apps: a component imports its words
 * from here and never types them.
 *
 * A screen still owns the words about its own things ("No tasks yet.", "You
 * changed your major and have not saved it."). What is here is what a
 * component says whatever screen it is on.
 */

/**
 * The statuses a status symbol draws. Late is the same yellow clock as
 * waiting, and the word tells them apart (2026-12-01). A duplicate is two
 * overlapping circles: someone else on the list may be this person (#5985).
 */
export const STATUS_SYMBOLS = [
  "done",
  "waiting",
  "late",
  "excused",
  "absent",
  "duplicate",
] as const;

export type StatusSymbolName = (typeof STATUS_SYMBOLS)[number];

/**
 * The word a status shows on hover or tap when its screen gives none. A
 * screen passes its own where the thing has a better one: "Here",
 * "Approved", "Waiting for approval", "Missed", "Not approved".
 */
export const STATUS_WORDS: Readonly<Record<StatusSymbolName, string>> = {
  done: "Done",
  waiting: "Waiting",
  late: "Late",
  excused: "Excused",
  absent: "Absent",
  duplicate: "Possible duplicate",
};

/**
 * A value the viewer can see but not change (Paul, 2026-12-14: "there needs
 * to be a clear difference between what is something you change and what's
 * just a fact"). It is drawn as a fact, never a greyed control: the value in
 * plain words, and a lock whose word on hover or tap says why. A section the
 * viewer can only read carries "View only" with the lock, never a sentence
 * under it.
 */
export const LOCKED_WORDS = {
  viewOnly: "View only",
  /** A setting that is on or off, as a fact. */
  on: "On",
  off: "Off",
  /** A value the viewer can only read that has none. */
  notSet: "Not set",
  /**
   * The lock's word when the screen gives no reason of its own. A hover
   * word, so it names the fact in a few words (`hover-words.ts`).
   */
  why: "Locked for your role",
  /** A lock on something at or above the viewer's own rank. */
  rank: "Your rank or higher",
  /** While the viewer's reach is still loading. */
  checking: "Checking your role",
} as const;

/**
 * The unsaved-changes guard (Paul, 2026-11-30): leaving keeps the draft and
 * marks it; Cancel, the X or anything else that would throw it away asks
 * first. The line under the title is the screen's, and says what changed.
 */
export const UNSAVED_CHANGES_WORDS = {
  title: "Discard your changes?",
  keep: "Keep editing",
  discard: "Discard",
  /** Beside a form that opened with a kept draft in it. */
  draftRestored: "Draft restored",
} as const;

/** The create control: "New event", "New task", "New folder". */
export function newThingLabel(thing: string): string {
  return `New ${thing}`;
}

/**
 * A greyed action's hover word while there is no connection (`hover-words.ts`).
 * A toast or a line under a field still says the whole sentence.
 */
export const OFFLINE_WORD = "Offline";

/** The names of the controls a page header and a field carry. */
export const CONTROL_WORDS = {
  search: "Search",
  clear: "Clear",
  clearSearch: "Clear search",
  filter: "Filter",
  more: "More",
  close: "Close",
  cancel: "Cancel",
  back: "Back",
  /** A pane beside the page takes the middle; one in the middle, the window. */
  expand: "Expand",
  shrink: "Shrink",
  dismiss: "Dismiss",
  remove: "Remove",
  rename: "Rename",
  retry: "Retry",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  /** A zoom's steps: a file's (Resources) and a photo viewer's (#8280). */
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
} as const;

/**
 * A list a person reorders (`Sortable` on both apps): the grip's name, what
 * a screen reader offers in place of a drag, and what a move says.
 */
export const SORTABLE_WORDS = {
  reorder: (label: string) => `Reorder ${label}`,
  moveUp: "Move up",
  moveDown: "Move down",
  /** Where a moved row landed: "Spring housing forms, 2 of 4". */
  movedTo: (label: string, at: number, of: number) =>
    `${label}, ${at} of ${of}`,
} as const;

/** The Filter button once filters are on: "Filter, 2 on". */
export function filterButtonLabel(count: number): string {
  return count > 0
    ? `${CONTROL_WORDS.filter}, ${count} on`
    : CONTROL_WORDS.filter;
}

/** How many filters are on, after the view they narrow: "Schedule · 2 filters". */
export function filtersOn(count: number): string {
  return count === 1 ? "1 filter" : `${count} filters`;
}

/**
 * The filters that are on, as removable chips under a page's header:
 * each says its row and its value, and
 * Clear all comes once two or more are on.
 */
export const FILTER_CHIP_WORDS = {
  group: "Filters on",
  clearAll: "Clear all",
  remove: (row: string, value: string) => `Remove filter ${row}: ${value}`,
} as const;

/** A filter picked as two ends (`rangeFilterRow`): graduating years. */
export const FILTER_RANGE_WORDS = {
  from: "From",
  to: "To",
  between: (from: string, to: string) => `${from} to ${to}`,
  since: (from: string) => `${from} and later`,
  until: (to: string) => `${to} and earlier`,
} as const;

/** A search that matched nothing: one line where the rows would be. */
export function nothingMatchesLine(query: string): string {
  return `Nothing for "${query.trim()}"`;
}

/**
 * The error card's own words: its title when a screen has no better one, and
 * its retry. What went wrong and what to do is not written here: the card
 * reads it from the failure, through the words both apps already share
 * (`errorCopy` in `@repo/hooks`), so one failure reads one way everywhere.
 */
export const ERROR_CARD_WORDS = {
  title: "This didn't load",
  retry: "Try again",
} as const;

/**
 * A pressed Try again shows it for at least this long, however fast the
 * answer is no: without it a press looks like nothing heard it.
 */
export const RETRY_SHOWN_MS = 600;

/** The action a toast offers to take back what was just done. */
export const TOAST_UNDO_WORD = "Undo";

/**
 * One toast line out of what failed and why: "Couldn't pin message. You
 * can't pin here." A reason that already starts with the title isn't given
 * it twice, and anything empty or not words is left out.
 */
export function toastLine(title: unknown, reason: unknown): string {
  const [head, tail] = [title, reason].map((part) =>
    typeof part === "string" ? part.trim() : "",
  ) as [string, string];
  if (!head || !tail) return head || tail;
  if (tail.startsWith(head)) return tail;
  return /[.!?]$/.test(head) ? `${head} ${tail}` : `${head}. ${tail}`;
}

/**
 * What a screen reader hears when a toast appears: its line, then that its
 * action is there, so nobody has to go looking to learn that Undo is on
 * offer: "Deleted. Undo available." A toast with no action is its line.
 */
export function toastSpokenLine(line: string, actionLabel?: string): string {
  const said = line.trim();
  const action = actionLabel?.trim();
  if (!action) return said;
  const sentence = /[.!?]$/.test(said) ? said : `${said}.`;
  return `${sentence} ${action} available.`;
}

/**
 * The letters a face shows when it has no picture: the first letter of each
 * of the first two words of the name, so "Elias Brandt" is "EB" and "Mary
 * Ann Smith" is "MA", the rule both apps already drew a member by. A one-word
 * name is one letter. The same on both apps, so a person is the same letters
 * everywhere. An empty name gives an empty string: the caller draws the
 * loading shape, never a made-up identity.
 *
 * A chapter's mark is not this: it has its own precedence (logo, short name,
 * letters, initials) in `resolveChapterMark`.
 */
export function faceInitials(name: string | null | undefined): string {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => (Array.from(word)[0] ?? "").toUpperCase())
    .join("");
}

/**
 * What a screen reader hears for a face: the name, and the away word when
 * the person is not around ("Maya Kim, Idle"; #6680). No name, no label:
 * the bare shape says nothing rather than a made-up identity.
 */
export function faceLabel(
  name: string | null | undefined,
  away: string | null | undefined,
): string | undefined {
  if (!name) return undefined;
  return away ? `${name}, ${away}` : name;
}

/** The close of a page's header, named for its page: "Close Calendar". */
export function closeLabel(title: string): string {
  return `${CONTROL_WORDS.close} ${title}`;
}

/** A pane's expand, and its way back, named for what is in it. */
export function resizeLabel(to: "larger" | "smaller", title: string): string {
  const word = to === "larger" ? CONTROL_WORDS.expand : CONTROL_WORDS.shrink;
  return `${word} ${title}`;
}

/** The "..." of a page's header or a row, named for its thing: "More for Calendar". */
export function moreLabel(title: string): string {
  return `${CONTROL_WORDS.more} for ${title}`;
}

/**
 * The "..." a narrow page header folds its views, Filter and side-pane
 * symbols into (#6763), named apart from the page's own "..." that may sit
 * inside it: "More controls for Rush".
 */
export function moreControlsLabel(title: string): string {
  return `${CONTROL_WORDS.more} controls for ${title}`;
}

/** Leaves a list a menu shows in its own place: "Back from More". */
export function menuBackLabel(list: string): string {
  return `${CONTROL_WORDS.back} from ${list}`;
}

/** The back of a page's header, named for where it goes: "Back to Calendar". */
export function backLabel(to: string): string {
  return `${CONTROL_WORDS.back} to ${to}`;
}
