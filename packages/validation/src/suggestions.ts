/**
 * The suggestions board (#8869; `spec/behavior/suggestions.md`): its limits,
 * its codes and the words both apps draw. The database decides who sees a
 * name (`suggestion_person`); a `null` author here means this viewer may not.
 */

/** `suggestions_title_check` holds the same number. */
export const SUGGESTION_TITLE_MAX = 120;
/** `suggestions_details_check` holds the same number. */
export const SUGGESTION_DETAILS_MAX = 2000;
export const SUGGESTION_COMMENT_MAX = 2000;
/** What one person can post in 24 hours. */
export const SUGGESTIONS_PER_DAY = 10;
export const SUGGESTIONS_PAGE_SIZE = 50;
/** The form looks for the same idea once this much is typed. */
export const SUGGESTION_MATCH_MIN = 4;
export const SUGGESTION_SEARCH_MAX = 200;

/** Where the board opens, on the web and as a link. */
export const SUGGESTIONS_PATH = "/suggestions";

/** `unanswered` is Frapp's team's own view. */
export const SUGGESTION_VIEWS = ["unanswered", "top", "new", "yours"] as const;
export type SuggestionView = (typeof SUGGESTION_VIEWS)[number];

/** What a suggestion the board shows can be. */
export const SUGGESTION_STATES = [
  "open",
  "building",
  "built",
  "closed",
] as const;
export type SuggestionState = (typeof SUGGESTION_STATES)[number];

export const SUGGESTION_NOT_FOUND_CODE = "suggestion.not_found";
export const SUGGESTION_DAILY_LIMIT_CODE = "suggestion.daily_limit";
export const SUGGESTION_TEAM_ONLY_CODE = "suggestion.team_only";
export const SUGGESTION_MERGE_REFUSED_CODE = "suggestion.merge_refused";
export const SUGGESTION_BLOCK_REFUSED_CODE = "suggestion.block_refused";

/** Someone the viewer may see by name: their own chapter's, or anyone to Frapp's team. */
export interface SuggestionPerson {
  user_id: string;
  name: string;
  avatar_url: string | null;
  /** Only for Frapp's team. */
  chapter_name: string | null;
}

/** A suggestion as a list draws it. */
export interface SuggestionCard {
  id: string;
  title: string;
  state: SuggestionState;
  created_at: string;
  mine: boolean;
  /** Null when it came from another chapter. */
  author: SuggestionPerson | null;
  upvotes: number;
  upvoted: boolean;
  /** How many of the upvotes are the viewer's own chapter's. */
  own_chapter_upvotes: number;
  /** Up to three of those, the viewer first. */
  own_chapter_upvoters: SuggestionPerson[];
  /** How many chapters upvoted it. Only for Frapp's team. */
  upvote_chapters: number | null;
  comments: number;
  /** Whether Frapp has answered. */
  answered: boolean;
}

export interface SuggestionComment {
  id: string;
  body: string;
  created_at: string;
  mine: boolean;
  from_team: boolean;
  /**
   * Tells unnamed people in one thread apart, and nothing else: 0 is who
   * suggested it. Null on Frapp's answer.
   */
  person: number | null;
  author: SuggestionPerson | null;
}

/** One suggestion, open. */
export interface Suggestion extends SuggestionCard {
  details: string | null;
  edited_at: string | null;
  thread: SuggestionComment[];
  /** Upvotes from each chapter, most first. Only for Frapp's team. */
  chapters: { name: string; upvotes: number }[] | null;
}

export interface SuggestionDraft {
  title: string;
  details: string;
}

export const EMPTY_SUGGESTION_DRAFT: SuggestionDraft = {
  title: "",
  details: "",
};

/** One line, each run of spaces made one. */
export function tidySuggestionTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim();
}

/** What's in the way of posting it, as the greyed button's hover words. */
export function suggestionDraftProblem(draft: SuggestionDraft): string | null {
  const title = tidySuggestionTitle(draft.title);
  if (!title) return SUGGESTION_WORDS.titleNeeded;
  if (title.length > SUGGESTION_TITLE_MAX) return SUGGESTION_WORDS.titleLong;
  if (draft.details.trim().length > SUGGESTION_DETAILS_MAX) {
    return SUGGESTION_WORDS.detailsLong;
  }
  return null;
}

/** A draft as it is sent. */
export function suggestionFromDraft(draft: SuggestionDraft): {
  title: string;
  details: string | null;
} {
  return {
    title: tidySuggestionTitle(draft.title),
    details: draft.details.trim() || null,
  };
}

/** Whether leaving would lose anything typed. */
export function suggestionDraftChanged(
  draft: SuggestionDraft,
  from: SuggestionDraft = EMPTY_SUGGESTION_DRAFT,
): boolean {
  return (
    draft.title.trim() !== from.title.trim() ||
    draft.details.trim() !== from.details.trim()
  );
}

const plural = (count: number, one: string, many: string): string =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export const SUGGESTION_WORDS = {
  door: "Suggestions for Frapp",
  title: "Suggestions for Frapp",
  /** The page's name where the whole of it doesn't fit: a phone's width. */
  titleShort: "Suggestions",
  one: "Suggestion",
  add: "New suggestion",
  edit: "Edit suggestion",
  views: {
    unanswered: "Unanswered",
    top: "Top",
    new: "New",
    yours: "Yours",
  } satisfies Record<SuggestionView, string>,
  /** What a folded switch says during a search, which is over every view. */
  allViews: "All suggestions",
  states: {
    open: "Open",
    building: "Building",
    built: "Built",
    closed: "Closed",
  } satisfies Record<SuggestionState, string>,

  search: (total: number) =>
    total === 0
      ? "Search suggestions"
      : `Search ${plural(total, "suggestion", "suggestions")}`,
  loading: "Loading suggestions",
  loadingOne: "Loading the suggestion",
  none: "No suggestions yet",
  first: "Make the first one",
  noneYours: "Nothing of yours yet",
  noneUnanswered: "Nothing waiting on an answer",
  noneFound: (query: string) => `Nothing for "${query}"`,
  loadFailed: "Couldn't load suggestions",
  oneFailed: "Couldn't load this suggestion",
  gone: "This suggestion is gone",

  you: "You",
  another: "Another chapter",
  frapp: "Frapp",
  edited: "Edited",

  upvote: "Upvote",
  upvoted: "Your upvote",
  upvotes: "Upvotes",
  upvoteCount: (count: number) => plural(count, "upvote", "upvotes"),
  comments: (count: number) => plural(count, "comment", "comments"),
  answered: "Frapp answered",
  people: (count: number) => plural(count, "person", "people"),
  // One piece: a phone's row wraps between facts, never inside one.
  chapters: (count: number) =>
    plural(count, "chapter", "chapters").replace(" ", "\u00a0"),
  moreChapters: (count: number) =>
    plural(count, "more chapter", "more chapters"),
  more: (count: number) => `${count.toLocaleString("en-US")} more`,

  titleLabel: "Suggestion",
  titlePlaceholder: "What would make Frapp better?",
  detailsLabel: "Details",
  detailsPlaceholder: "How it works today, and what would be better (optional)",
  matches: "Already suggested",
  readBy: "Every chapter can read this.",
  nameSeenBy: (chapter: string) => `${chapter} and Frapp see your name.`,
  post: "Post",
  save: "Save",
  titleNeeded: "Suggestion needed",
  titleLong: "Suggestion too long",
  detailsLong: "Details too long",
  comment: "Comment to every chapter",
  answer: "Answer as Frapp",
  send: "Send",
  commentNeeded: "Comment needed",
  commentLong: "Comment too long",

  menuEdit: "Edit",
  menuCopyLink: "Copy link",
  menuCopyText: "Copy text",
  menuDelete: "Delete",
  menuBlock: "Block this person",
  menuReport: "Report",
  menuBuilding: "Mark as building",
  menuBuilt: "Mark as built",
  menuReopen: "Mark as open",
  menuMerge: "Merge into another",
  menuIssue: "Make a GitHub issue",
  menuClose: "Close suggestion",
  menuRemove: "Remove",

  deleteTitle: "Delete this suggestion?",
  deleteBody: "Its upvotes and comments go too.",
  deleted: "Suggestion deleted",
  deleteCommentTitle: "Delete this comment?",
  commentDeleted: "Comment deleted",
  removeTitle: "Remove this suggestion?",
  removeBody: "Every chapter stops seeing it.",
  removed: "Suggestion removed",
  removeCommentTitle: "Remove this comment?",
  commentRemoved: "Comment removed",
  blockTitle: "Block this person?",
  blockBody: "You won't see their suggestions or comments.",
  block: "Block",
  blocked: "Blocked",
  someoneBlocked: "Someone at another chapter",
  /** Under Blocked members when some are from the board and some aren't. */
  blocksScope: "Blocks on your chapter's members apply in this chapter only.",
  unblockTitle: "Unblock this person?",
  unblockBody: "You'll see their suggestions and comments again.",
  unblock: "Unblock",
  unblocked: "Unblocked",
  builtTitle: "Mark this as built?",
  builtBody:
    "Whoever wrote it and everyone who upvoted it are told, the first time only.",
  builtDone: "Marked as built",
  mergeTitle: "Merge into another",
  mergeConfirmTitle: "Merge these two?",
  mergeConfirmBody: (into: string) =>
    `Upvotes and comments move to "${into}". This can't be undone.`,
  merge: "Merge",
  merged: "Suggestions merged",

  reportSuggestion: "Report suggestion",
  reportComment: "Report comment",
  reportSent: "Report sent to Frapp",

  linkCopied: "Link copied",
  textCopied: "Text copied",

  postFailed: "Couldn't post your suggestion",
  saveFailed: "Couldn't save your suggestion",
  commentFailed: "Couldn't post your comment",
  upvoteFailed: "Couldn't save your upvote",
  deleteFailed: "Couldn't delete it",
  removeFailed: "Couldn't remove it",
  stateFailed: "Couldn't change it",
  mergeFailed: "Couldn't merge them",
  blockFailed: "Couldn't block them",
  unblockFailed: "Couldn't unblock them",
  copyFailed: "Couldn't copy it",
} as const;

/** The notices the board sends, whose body is the suggestion's own title. */
export const SUGGESTION_NOTICE = {
  answered: "Frapp answered your suggestion",
  built: "Frapp built your suggestion",
  builtUpvoted: "Frapp built one you upvoted",
} as const;

/** The path of one suggestion. */
export function suggestionPath(id: string): string {
  return `${SUGGESTIONS_PATH}?suggestion=${encodeURIComponent(id)}`;
}

/**
 * GitHub's own new-issue page, holding only a link to the suggestion: the
 * repository is public, so nobody's words are copied there. Whoever files it
 * writes the title.
 */
export function suggestionIssueUrl(appOrigin: string, id: string): string {
  const body = `From a suggestion: ${appOrigin}${suggestionPath(id)}`;
  return `https://github.com/frapplive/Frapp/issues/new?body=${encodeURIComponent(body)}`;
}
