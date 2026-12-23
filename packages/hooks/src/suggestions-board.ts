import { formatLastReplyWhen, formatMessageTime } from "@repo/formatting";
import {
  firstNameOf,
  SUGGESTION_VIEWS,
  SUGGESTION_WORDS as WORDS,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
  type SuggestionPerson,
  type SuggestionState,
  type SuggestionView,
} from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";

/**
 * What the suggestions board shows (#8869; `spec/behavior/suggestions.md`),
 * worked out once for web and the phone: whose name a row says, what its
 * menu holds, and what an upvote does to it before the server answers.
 */

/**
 * One board for every chapter, but cached by chapter: which names it holds
 * depends on the chapter it was read in.
 */
export const suggestionKeys = createChapterQueryKeys("suggestions");

/** Up to this many of your own chapter's faces on a row. */
const FACES_SHOWN = 3;

/** The board's views, in order; the first is Frapp's team's alone. */
export function suggestionViews(
  team: boolean,
  unanswered: number | null,
): { value: SuggestionView; label: string; count?: number }[] {
  return SUGGESTION_VIEWS.filter((view) => team || view !== "unanswered").map(
    (view) => ({
      value: view,
      label: WORDS.views[view],
      ...(view === "unanswered" && unanswered ? { count: unanswered } : {}),
    }),
  );
}

/** What an empty list says. */
export function suggestionsEmptyLine(view: SuggestionView, query: string) {
  if (query) return WORDS.noneFound(query);
  if (view === "yours") return WORDS.noneYours;
  return view === "unanswered" ? WORDS.noneUnanswered : WORDS.none;
}

/** Who a suggestion or a comment is from, as this viewer may know them. */
export function suggestionWho({
  mine,
  author,
  from_team = false,
}: Pick<SuggestionCard, "mine" | "author"> & { from_team?: boolean }): string {
  if (from_team) return WORDS.frapp;
  if (mine) return WORDS.you;
  if (!author) return WORDS.another;
  return author.chapter_name
    ? `${author.name}, ${author.chapter_name}`
    : author.name;
}

/** A row's line: "Jordan Ellis · Monday". */
export function suggestionByline(card: SuggestionCard, now?: Date): string {
  const day = formatLastReplyWhen(card.created_at, now);
  return `${suggestionWho(card)} · ${day.startsWith("at ") ? "today" : day}`;
}

/**
 * When an open suggestion was posted: "Monday at 4:12 PM · Edited". The time
 * stays on one line, whatever name comes before it.
 */
export function suggestionWhen(
  suggestion: SuggestionCard & { edited_at?: string | null },
  now?: Date,
): string {
  const when = formatMessageTime(suggestion.created_at, now).replaceAll(
    " ",
    "\u00a0",
  );
  return suggestion.edited_at ? `${when} · ${WORDS.edited}` : when;
}

/** Your own chapter's upvoters on a row, and how many more there are. */
export function suggestionFaces(card: SuggestionCard): {
  people: SuggestionPerson[];
  more: number;
} {
  const people = card.own_chapter_upvoters.slice(0, FACES_SHOWN);
  return { people, more: card.own_chapter_upvotes - people.length };
}

/**
 * Who in your chapter upvoted it: "You, Devin, Tess and 9 more in
 * Northfield". Only you is "You" alone, and nobody is nothing. You are told by
 * who you are, not by `upvoted`: your upvote may have come from another
 * chapter you are in, and then this one's first name is somebody else's.
 */
export function suggestionUpvoters(
  card: SuggestionCard,
  chapter: string,
  viewerId: string | null,
): string | null {
  const { people, more } = suggestionFaces(card);
  if (people.length === 0) return null;
  const isYou = ({ user_id }: SuggestionPerson) => user_id === viewerId;
  if (people.every(isYou) && more === 0) return WORDS.you;
  const names = people
    .map((person) =>
      isYou(person) ? WORDS.you : (firstNameOf(person.name) ?? person.name),
    )
    .join(", ");
  return more > 0
    ? `${names} and ${WORDS.more(more)} in ${chapter}`
    : `${names} in ${chapter}`;
}

/** A row read out: what it asks for, whose it is, and what has come of it. */
export function suggestionLabel(card: SuggestionCard, now?: Date): string {
  return [
    card.title,
    suggestionByline(card, now),
    WORDS.upvoteCount(card.upvotes),
    WORDS.comments(card.comments),
    card.state === "open" ? null : WORDS.states[card.state],
    card.answered ? WORDS.answered : null,
  ]
    .filter(Boolean)
    .join(". ");
}

/** The most chapters the team's bars show before "7 more chapters". */
const CHAPTERS_SHOWN = 4;

/** Upvotes by chapter as bars, each against the largest. */
export function suggestionChapterBars(
  suggestion: Suggestion,
  all: boolean,
): {
  bars: { name: string; upvotes: number; share: number }[];
  more: number;
} {
  const chapters = suggestion.chapters ?? [];
  const shown = all ? chapters : chapters.slice(0, CHAPTERS_SHOWN);
  const most = Math.max(1, ...chapters.map(({ upvotes }) => upvotes));
  return {
    bars: shown.map((chapter) => ({
      ...chapter,
      share: chapter.upvotes / most,
    })),
    more: chapters.length - shown.length,
  };
}

// Menus ------------------------------------------------------------------------

export type SuggestionAction =
  | "edit"
  | "copyLink"
  | "copyText"
  | "building"
  | "built"
  | "reopen"
  | "merge"
  | "issue"
  | "block"
  | "report"
  | "close"
  | "remove"
  | "delete";

/** Each action's words, and whether it is drawn red. */
export const SUGGESTION_ACTIONS: Readonly<
  Record<SuggestionAction, { label: string; danger?: boolean }>
> = {
  edit: { label: WORDS.menuEdit },
  copyLink: { label: WORDS.menuCopyLink },
  copyText: { label: WORDS.menuCopyText },
  building: { label: WORDS.menuBuilding },
  built: { label: WORDS.menuBuilt },
  reopen: { label: WORDS.menuReopen },
  merge: { label: WORDS.menuMerge },
  issue: { label: WORDS.menuIssue },
  block: { label: WORDS.menuBlock },
  report: { label: WORDS.menuReport, danger: true },
  close: { label: WORDS.menuClose },
  remove: { label: WORDS.menuRemove, danger: true },
  delete: { label: WORDS.menuDelete, danger: true },
};

/** The state an action sets, for the three that set one and Close. */
export const SUGGESTION_ACTION_STATE: Partial<
  Record<SuggestionAction, SuggestionState>
> = {
  building: "building",
  built: "built",
  reopen: "open",
  close: "closed",
};

export type SuggestionMenu = (SuggestionAction | "separator")[];

/** A suggestion's menu, in the order it is drawn. */
export function suggestionMenu(
  { mine, state }: Pick<SuggestionCard, "mine" | "state">,
  team: boolean,
): SuggestionMenu {
  const own: SuggestionMenu = mine ? ["edit", "copyLink"] : ["copyLink"];
  if (!team) {
    return [
      ...own,
      "separator",
      ...(mine ? (["delete"] as const) : (["block", "report"] as const)),
    ];
  }
  const states: SuggestionMenu = [];
  if (state !== "building") states.push("building");
  if (state !== "built") states.push("built");
  if (state !== "open") states.push("reopen");
  return [
    ...states,
    "merge",
    "issue",
    ...own,
    "separator",
    ...(state === "closed" ? [] : (["close"] as const)),
    mine ? "delete" : "remove",
  ];
}

/** A comment's menu. Frapp's answers can't be blocked, nor reported to Frapp. */
export function suggestionCommentMenu(
  { mine, from_team }: Pick<SuggestionComment, "mine" | "from_team">,
  team: boolean,
): SuggestionMenu {
  if (from_team && !team) return ["copyText"];
  const last: SuggestionMenu = mine
    ? ["delete"]
    : team
      ? ["remove"]
      : ["block", "report"];
  return ["copyText", "separator", ...last];
}

// An upvote before the server answers ------------------------------------------

/** The card once this viewer's upvote is on or off it. */
export function withUpvote<T extends SuggestionCard>(
  card: T,
  on: boolean,
  me: SuggestionPerson | null,
): T {
  if (card.upvoted === on) return card;
  const others = card.own_chapter_upvoters.filter(
    ({ user_id }) => user_id !== me?.user_id,
  );
  // One taken back may have been given from another chapter you are in, and
  // then it was never among this one's.
  const wasHere = others.length < card.own_chapter_upvoters.length;
  return {
    ...card,
    upvoted: on,
    upvotes: card.upvotes + (on ? 1 : -1),
    own_chapter_upvotes: card.own_chapter_upvotes + (on ? 1 : wasHere ? -1 : 0),
    own_chapter_upvoters:
      on && me ? [me, ...others].slice(0, FACES_SHOWN) : others,
  };
}
