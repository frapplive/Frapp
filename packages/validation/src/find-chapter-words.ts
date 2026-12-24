/**
 * Find your chapter (#8311), the same on web and the phone: where someone
 * signed in with no chapter lands. One search over what is already waiting
 * for them (an invite, their school's chapters), then the other ways in.
 * It replaced the four-button "No room yet" page, the founder's separate
 * search and its "Not listed" form (Paul, 2026-12-19: "4 of the same
 * buttons", "'Not listed' makes no sense").
 *
 * The examples are from the TV show Greek, never a real chapter (Paul,
 * 2026-12-19: "Default chapter should not be mine or any real one").
 */
export const FIND_CHAPTER_WORDS = {
  title: "Find your chapter",
  /** Here for a second chapter (the switcher's Join another chapter). */
  anotherTitle: "Join another chapter",
  searchLabel: "Search for your chapter",
  searchPlaceholder: "Organization, chapter or school",

  // What is waiting before anything is typed.
  invited: "Invited",
  /** The chapter they are already in, when they are here for another. */
  yours: "Your chapter",
  atYourSchool: "At your school",
  members: (count: number) => `${count} ${count === 1 ? "member" : "members"}`,

  // What the search answers.
  searching: "Searching",
  /** A directory row no chapter on Frapp has claimed: its row's button. */
  start: "Start",
  startLabel: (chapter: string) => `Start ${chapter}`,
  /** The last row, with what was typed: Add "Kappa Tau Gamma". */
  add: (typed: string) => `Add "${typed}"`,
  nothing: "No chapter by that name.",
  searchFailed: "Search isn't working right now.",

  // The other ways in, under the search.
  pasteLink: "Paste an invite link",
  /** Under Start a council: it leaves the app. */
  inBrowser: "In your browser",

  // A chapter that is already on Frapp.
  onFrappLine:
    "Joining takes an invite. Any member can send you the chapter's link.",
  close: "Close",

  // The account menu.
  account: "Account",

  // Add your chapter.
  addTitle: "Add your chapter",
  org: "Organization",
  orgExample: "Kappa Tau Gamma",
  chapter: "Chapter",
  chapterExample: "Optional",
  school: "School",
  schoolExample: "Cyprus-Rhodes University",
  kind: "Type",
  kindExample: "Choose",
  next: "Continue",
  /** Continue's word while a row the chapter can't be made without is empty. */
  missing: "Details needed",
  back: "Back",
} as const;
