import type { ShellPlace } from "@repo/validation";
import { S, type SymbolIcon } from "../ui/symbol";
import { PLACE_PATHS, type ShellRowId } from "./pages";

/**
 * How the sidebar's rows look, for the two things that draw them: the
 * sidebar, and the frame that stands in its place until the gate opens
 * (`app-frame.tsx`). One recipe, so nothing moves when one takes over from
 * the other.
 */

/** A place's symbol and address. Its name is `SHELL_PLACE_NAMES`. */
export const PLACES: Record<
  Exclude<ShellPlace, "chapterSettings">,
  { href: string; icon: SymbolIcon; row: ShellRowId }
> = {
  messages: { href: PLACE_PATHS.messages, icon: S.messages, row: "messages" },
  calendar: { href: PLACE_PATHS.calendar, icon: S.calendar, row: "calendar" },
  resources: { href: PLACE_PATHS.resources, icon: S.folder, row: "resources" },
  directory: { href: PLACE_PATHS.directory, icon: S.people, row: "more" },
  recruitment: {
    href: PLACE_PATHS.recruitment,
    icon: S.recruitment,
    row: "more",
  },
  photos: { href: PLACE_PATHS.photos, icon: S.photos, row: "more" },
};

/**
 * The sidebar's own rows; More holds the rest (Paul, 2026-11-30, 1:54 PM),
 * with Photos last (Paul, 2026-12-11, the 3H sheet; #7694).
 */
export const ROW_PLACES = ["messages", "calendar", "resources"] as const;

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
