import {
  COUNCIL_CHAPTERS_COPY,
  SHELL_PLACE_NAMES,
  type ShellPlace,
} from "@repo/validation";
import type { SymbolName } from "@repo/ui/web/symbol";
import { PAGE_PATHS, PLACE_PATHS, type ShellRowId } from "./pages";

/**
 * How the sidebar's rows look, for the two things that draw them: the
 * sidebar, and the frame that stands in its place until the gate opens
 * (`app-frame.tsx`). One recipe, so nothing moves when one takes over from
 * the other.
 */

/** A place's symbol and address. Its name is `SHELL_PLACE_NAMES`. */
export const PLACES: Record<
  Exclude<ShellPlace, "chapterSettings">,
  { href: string; icon: SymbolName; row: ShellRowId }
> = {
  messages: { href: PLACE_PATHS.messages, icon: "messages", row: "messages" },
  calendar: { href: PLACE_PATHS.calendar, icon: "calendar", row: "calendar" },
  resources: { href: PLACE_PATHS.resources, icon: "folder", row: "resources" },
  directory: { href: PLACE_PATHS.directory, icon: "people", row: "more" },
  recruitment: {
    href: PLACE_PATHS.recruitment,
    icon: "recruitment",
    row: "more",
  },
  photos: { href: PLACE_PATHS.photos, icon: "photos", row: "more" },
};

/**
 * The sidebar's own rows; More holds the rest (Paul, 2026-11-30, 1:54 PM),
 * with Photos last (Paul, 2026-12-11, the 3H sheet; #7694).
 */
const ROW_PLACES = ["messages", "calendar", "resources"] as const;
export const MORE_PLACES = ["directory", "recruitment", "photos"] as const;

/** A row the sidebar draws: one of the places, or one of a council's own. */
export type NavRow = {
  key: string;
  href: string;
  icon: SymbolName;
  row: ShellRowId;
  name: string;
};

/** Each of the sidebar's own places, as a row. */
export const PLACE_ROWS = ROW_PLACES.map((place) => ({
  key: place,
  ...PLACES[place],
  name: SHELL_PLACE_NAMES[place],
}));

/**
 * A council's Chapters, its home (3H step 3, #7695): first after Messages,
 * as today's council sidebar has it (`hasCouncilChapters`; the phone's
 * council page leads with it, #8307).
 */
export const CHAPTERS_ROW: NavRow = {
  key: "chapters",
  href: PAGE_PATHS.chapters,
  icon: "council",
  row: "chapters",
  name: COUNCIL_CHAPTERS_COPY.title,
};

/** A council's Recruitment (#8788), ahead of its Chapters. */
export const COUNCIL_RECRUITMENT_ROW: NavRow = {
  key: "council-recruitment",
  href: PAGE_PATHS.councilRecruitment,
  icon: "recruitment",
  row: "council-recruitment",
  name: SHELL_PLACE_NAMES.recruitment,
};

/** A council's Calendar (#8909), the first row after Messages. */
export const COUNCIL_CALENDAR_ROW: NavRow = {
  key: "council-calendar",
  href: PAGE_PATHS.councilCalendar,
  icon: "calendar",
  row: "council-calendar",
  name: SHELL_PLACE_NAMES.calendar,
};

/**
 * The rows only a council has, in the order it has them. The frame draws
 * them for everyone and hides them unless its copy says otherwise, so a new
 * one goes here and nowhere else.
 */
export const COUNCIL_ROWS: readonly NavRow[] = [
  COUNCIL_CALENDAR_ROW,
  COUNCIL_RECRUITMENT_ROW,
  CHAPTERS_ROW,
];

/** The key of every row a member may not have, for the frame's copy. */
export const FRAME_ROWS: readonly string[] = [
  ...COUNCIL_ROWS.map(({ key }) => key),
  "calendar",
  "resources",
  "more",
];

export const NAV_ROW_BASE_CLASS =
  "fr:flex fr:h-nav-row fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body fr:font-semibold";

/**
 * A whole list per state: `cn` joins and never merges. The current place is
 * on a neutral lens with its symbol and word in the chapter's colour, as the
 * phone's tab bar marks its tab (Paul's pick, 2026-12-03, #6707). The lens is
 * the solid held grey, so the chapter's colour on it keeps AA over any wash
 * (the engine measures accent text on `--popover`, the held grey's twin),
 * and it never matches an open menu's `fill-active`.
 */
export const NAV_ROW_CLASSES = {
  current: "fr:bg-held fr:text-accent-text",
  rest: "fr:bg-transparent fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text fr:data-[state=open]:bg-fill-active",
} as const;

export const RAIL_ROW_BASE_CLASS =
  "fr:relative fr:grid fr:size-control fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-control fr:border-0";

/** The chapter's name and the bell, across the sidebar's top. */
export const SIDEBAR_HEAD_CLASS =
  "fr:flex fr:h-12 fr:shrink-0 fr:items-center fr:gap-2.5 fr:px-2";

/** New and Search, under it. */
export const SIDEBAR_ACTIONS_CLASS =
  "fr:flex fr:shrink-0 fr:items-center fr:gap-2 fr:px-1 fr:pt-2 fr:pb-2.5";

/** The rail's line between its controls and its places. */
export const RAIL_LINE_CLASS = "fr:my-1.5 fr:h-px fr:w-6 fr:bg-line";
