/**
 * What each empty place shows (#9088): its picture, one short line, and the
 * button that adds the first one. Both apps draw it with `EmptyPlace`
 * (`frapp/ui/empty-place.tsx`), so a place reads the same on each. The
 * pictures are `EMPTY_ART` in `@repo/theme/empty-art`, by the names here.
 *
 * A line is a joke about the place, never an explanation of it: not what the
 * page is for, what will show up here or what to press. It holds for anyone
 * (someone years in, any organization) and never blames the reader.
 *
 * What is wrong, gone, off or not this person's to open stays one plain line
 * (`EmptyLine`): a joke there would make light of it.
 */
export type EmptyPlaceShown = {
  readonly art: string;
  readonly line: string;
  /**
   * The button that adds the first one. The picture's missing piece holds a +
   * and does the same. A place with nothing to add from it has none.
   */
  readonly add?: string;
  /** One row of a list or a settings page, not the whole page. */
  readonly row?: true;
};

export const EMPTY_PLACES = {
  /* A council's pages. */
  chapters: {
    art: "street",
    line: "Looks like nobody's moved in yet.",
    add: "Invite a chapter",
  },
  councilEvents: {
    art: "lights",
    line: "All lit up, nowhere to be.",
    add: "New event",
  },
  councilRecruitment: {
    art: "door",
    line: "The porch light's on.",
    add: "New season",
  },

  /* A chapter's pages. */
  calendar: { art: "calendar", line: "Suspiciously free.", add: "New event" },
  /** One quiet day, under the phone's month. */
  day: { art: "calendar", line: "Wide open.", add: "New event", row: true },
  needsYou: { art: "hammock", line: "Nothing to do. Enjoy it." },
  myTasks: {
    art: "hammock",
    line: "Nothing to do. Enjoy it.",
    add: "New task",
  },
  chapterTasks: {
    art: "notes",
    line: "The whole board's clear.",
    add: "New task",
  },
  /** Tasks this person gave out, none still open. */
  givenTasks: { art: "notes", line: "No errands out.", add: "New task" },
  /** Whole chapter for a member: what is up for grabs, never the whole board. */
  openTasks: {
    art: "notes",
    line: "Nothing up for grabs.",
    add: "New task",
  },
  messages: { art: "cans", line: "Is this thing on?", add: "New message" },
  channel: { art: "megaphone", line: "Say something. Anything." },
  /** A channel this person can't post in. */
  quietChannel: { art: "cricket", line: "It's quiet. Too quiet." },
  thread: { art: "cricket", line: "Crickets." },
  pinned: { art: "pins", line: "Nothing's made the board yet." },
  /** A channel's sign-up links. */
  links: { art: "pins", line: "Nothing to sign up for." },
  /** A form nobody has answered. */
  responses: { art: "cans", line: "All ears." },
  directory: {
    art: "hooks",
    line: "It's roomy in here.",
    add: "Invite someone",
  },
  /** Nobody waiting to join. */
  invites: {
    art: "door",
    line: "Nobody at the door.",
    add: "Invite someone",
  },
  alumni: { art: "caps", line: "No caps in the air yet." },
  photos: {
    art: "polaroids",
    line: "No photographic evidence yet.",
    add: "New album",
  },
  album: { art: "camera", line: "Nothing developed yet.", add: "Add photos" },
  documents: {
    art: "cabinet",
    line: "The tidiest filing cabinet around.",
    add: "Upload",
  },
  folder: { art: "folder", line: "Just a folder, for now.", add: "Upload" },
  minutes: {
    art: "gavel",
    line: "The gavel hasn't dropped yet.",
    add: "New minutes",
  },
  backwork: {
    art: "books",
    line: "No past exams. Good luck out there.",
    add: "Upload",
  },
  recruitment: {
    art: "nametags",
    line: "No first impressions yet.",
    add: "New prospect",
  },
  serviceHours: {
    art: "garden",
    line: "Nothing planted yet.",
    add: "Log hours",
  },
  /** Someone else's on their card, and the chapter's ledger. */
  pointsHistory: { art: "shelf", line: "Nothing on the shelf yet.", row: true },
  study: { art: "books", line: "No late nights yet." },
  points: { art: "shelf", line: "Plenty of room on the shelf." },
  suggestions: {
    art: "bulb",
    line: "Got a bright idea?",
    add: "New suggestion",
  },
  askThreads: { art: "ball", line: "Ask away.", add: "New thread" },
  notifications: { art: "bell", line: "Not a peep." },

  /* One row, in a section or a settings list. */
  signups: { art: "cricket", line: "Quiet so far.", row: true },
  schoolShares: {
    art: "folder",
    line: "Top secret, for now.",
    add: "Add address",
    row: true,
  },
  blocked: {
    art: "doghouse",
    line: "Nobody's in this chapter's doghouse.",
    row: true,
  },
  tags: {
    art: "tags",
    line: "Nothing tagged yet.",
    add: "Add a tag",
    row: true,
  },
  questions: {
    art: "cans",
    line: "No questions asked.",
    add: "Add a question",
    row: true,
  },
  types: {
    art: "tags",
    line: "One of a kind. Well, none.",
    add: "New type",
    row: true,
  },
  reviews: { art: "hammock", line: "All signed off.", row: true },
  reports: { art: "hammock", line: "All quiet.", row: true },
  groups: { art: "hooks", line: "Nobody to round up yet.", row: true },
  owedHours: {
    art: "books",
    line: "Nobody owes a minute.",
    add: "Add people",
    row: true,
  },
  records: { art: "box", line: "Nothing in the attic yet.", row: true },

  /** A search that found nothing. Its line names what was typed. */
  search: { art: "flashlight", line: "Nothing here." },
  archive: { art: "box", line: "Nothing in the attic yet." },
} as const satisfies Record<string, EmptyPlaceShown>;

export type EmptyPlaceName = keyof typeof EMPTY_PLACES;

/** The way back from a search that found nothing. */
export const CLEAR_SEARCH = "Clear search";
