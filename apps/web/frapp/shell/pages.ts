import type { ProfileDoor } from "@repo/hooks/profile-records";
import type { PageWithReads } from "@repo/hooks/place-reads";
import { isSettingsPath } from "@repo/hooks/settings-pages";
import {
  COUNCIL_CHAPTERS_COPY,
  ONE_SHOT_ADDRESS_PARAMS,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  SUGGESTION_WORDS,
  SUGGESTIONS_PATH,
  WEB_ADDRESS_PARAMS,
  memberWebHref,
  type ShellPlace,
} from "@repo/validation";

/**
 * The new shell's pages: every page the shell opens, with the name its
 * header shows, the sidebar row it lights, and whether it can close.
 *
 * It is the one table the sidebar, the placeholders and the two route walks
 * read (`components/layout/every-page-has-a-way-back.spec.ts`), so a page
 * can't join the new tree without saying where it is in the app and how a
 * member gets back from it.
 *
 * A page keeps today's address until the flip decides otherwise
 * (`spec/ui/cutover.md`), so Calendar is at `/events`, Resources at
 * `/documents`, the Directory at `/members`, Recruitment at `/rush` and
 * Photos at `/photos`.
 */

/**
 * The sidebar's own rows (Paul, 2026-11-30: More holds Directory and
 * Recruitment; 2026-12-11: and Photos). A council's space has its
 * Calendar (#8909), Recruitment (#8788) and Chapters (3H step 3, #7695)
 * after Messages.
 */
export type ShellRowId =
  | "messages"
  | "council-calendar"
  | "council-recruitment"
  | "chapters"
  | "calendar"
  | "resources"
  | "more";

export type ShellPage = {
  /** The address a member sees. */
  path: string;
  /** The page's name: its header, its tab's title, its sidebar row. */
  title: string;
  /**
   * The sidebar row that is lit while it is open. `null` for a page the
   * sidebar has no row for: it opens from a menu or a button, which shows
   * it instead.
   */
  row: ShellRowId | null;
  /**
   * Whether its header draws a close. A page beside chat closes back to
   * chat; chat and Messages are the shell's own pages, as today, and have
   * nothing to close to.
   */
  closes: boolean;
  /**
   * Whose reads it opens on (`PLACE_READS` in `@repo/hooks`). They load
   * before anyone presses its row and stay while the app is open, so a new
   * page names them here or says why it has none.
   */
  reads: PageWithReads | NoReads;
};

/** Why a page has nothing to load ahead. */
export type NoReads = {
  none:
    | "the shell already holds them"
    | "its own window loads them"
    | "it is drawn from the app"
    | "it opens on what this device holds"
    | "each read is logged as someone looking"
    | "only the few who review open it";
};

export const CHAT_PATH = "/chat";

/**
 * `path?new=<intent>`: the page opens the form its own New button opens
 * (`ONE_SHOT_ADDRESS_PARAMS.new`). Calendar's New event and New's actions
 * build it here, so the address has one spelling.
 */
export function newIntentPath(path: string, intent = "1"): string {
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}${ONE_SHOT_ADDRESS_PARAMS.new}=${intent}`;
}

/**
 * Where each of the member's places opens (`shellPlaces` in
 * `@repo/validation`): the one table the sidebar's rows and the gate's
 * council list are held to (`shell.spec.tsx`).
 */
export const PLACE_PATHS = {
  messages: "/messages",
  calendar: "/events",
  resources: "/documents",
  directory: "/members",
  recruitment: "/rush",
  // The chapter's albums (3H, #7694), at today's address.
  photos: "/photos",
  // The Settings window at Chapter (3F, #6456): the chapter's name opens it.
  chapterSettings: "/settings/chapter",
} as const satisfies Record<ShellPlace, string>;

/**
 * Where the pages that are none of the member's places open: the ones a
 * menu or a button leads to. Settings is one window with two doors (3F,
 * #6456): your menu opens it at User (`settings`), the chapter's name at
 * Chapter (`PLACE_PATHS.chapterSettings`).
 */
export const PAGE_PATHS = {
  profile: "/profile",
  settings: "/settings",
  /**
   * A page of Settings with an address of its own (#6720): your menu opens
   * it until Settings' window is built and holds it (#6456).
   */
  appearance: "/settings/appearance",
  whatsNew: "/whats-new",
  /** The board where chapters suggest things for Frapp (#8869). */
  suggestions: SUGGESTIONS_PATH,
  /**
   * A council's Chapters, its home (3H step 3, #7695), at today's address.
   * Not one of the shared places: the sidebar draws its row for a council
   * itself (`hasCouncilChapters`), as the phone's council page does (#8307).
   */
  chapters: "/chapters",
  /**
   * A council's Recruitment, its master list (#8788). A chapter's is a place
   * of its own (`PLACE_PATHS.recruitment`), at `/rush`.
   */
  councilRecruitment: "/recruitment",
  /**
   * A council's Calendar (#8909): the events its chapters come to. A
   * chapter's is a place of its own (`PLACE_PATHS.calendar`), at `/events`.
   */
  councilCalendar: "/council-events",
  /**
   * The service hours waiting for an approver, beside the page they were
   * pressed on: a conversation's card, the bell. Settings keeps a page of it.
   */
  serviceReview: "/service-review",
  /** A channel's reports, beside its conversation. Settings keeps every one. */
  channelReports: "/channel-reports",
  /** The officer setup checklist (#6563), opened from its row in the sidebar. */
  setup: "/setup",
} as const;

/**
 * Your Profile on a tab, `/profile?open=points|service|study` (3D7, #7439):
 * the address today's `/points`, `/service` and `/study` send to, and the
 * one today's Profile reads (`standingHref`).
 */
export function profilePath(door: ProfileDoor): string {
  return `${PAGE_PATHS.profile}?${WEB_ADDRESS_PARAMS.profile.open}=${door}`;
}

/** The Directory's Invited list. */
export const INVITED_PATH = `${PLACE_PATHS.directory}?${WEB_ADDRESS_PARAMS.members.tab}=invited`;

/**
 * The Directory's members, whole and at their top, which who asked to join a
 * council is over: a mark the page takes off once it has them so.
 */
export const JOIN_REQUESTS_PATH = `${PLACE_PATHS.directory}?${ONE_SHOT_ADDRESS_PARAMS.asks}=actives`;

/**
 * Someone's card, `/members?member=<userId>` (3D3, #7435): a row, Find, the
 * bell. It hangs from what was pressed, over whatever page that is, and a link
 * from outside opens it over the Directory (`boxAt`). Your own opens your
 * Profile.
 */
export function memberAddress(userId: string): string {
  return memberWebHref(userId);
}

/** Their points, at the side, for an officer who reads them. */
export function memberPointsAddress(userId: string): string {
  return `${memberAddress(userId)}&${WEB_ADDRESS_PARAMS.members.points}=1`;
}

/** One of your own service entries, over the page of your Profile it is on. */
export function serviceEntryAddress(
  entryId: string,
  door: ProfileDoor = "service",
): string {
  return `${profilePath(door)}&${WEB_ADDRESS_PARAMS.profile.entry}=${encodeURIComponent(entryId)}`;
}

/** Invite and Log hours, each a box over whatever page it is asked for on. */
export const INVITE_PATH = newIntentPath(PLACE_PATHS.directory);
export const LOG_HOURS_PATH = newIntentPath(profilePath("service"));

/** An album on Photos, `/photos?album=<id>`: a channel's menu, chat's offer. */
export function albumAddress(albumId: string): string {
  return `${PLACE_PATHS.photos}?${WEB_ADDRESS_PARAMS.photos.album}=${encodeURIComponent(albumId)}`;
}

/**
 * A prospect beside Recruitment's list, `/rush?prospect=<id>`: the bell's
 * notice about them.
 */
export function prospectAddress(candidateId: string): string {
  return `${PLACE_PATHS.recruitment}?${WEB_ADDRESS_PARAMS.rush.prospect}=${encodeURIComponent(candidateId)}`;
}

/** A channel's reports, `/channel-reports?channel=<id>`: its details' row. */
export function channelReportsAddress(channelId: string): string {
  return `${PAGE_PATHS.channelReports}?${WEB_ADDRESS_PARAMS.channelReports.channel}=${encodeURIComponent(channelId)}`;
}

/**
 * A vote on bids, `/rush?vote=<id>` (#7674): its notice, Needs you, and
 * Recruitment itself. Whoever votes can open it, with or without the page
 * it is under.
 */
export function bidVoteAddress(voteId: string): string {
  return `${PLACE_PATHS.recruitment}?${WEB_ADDRESS_PARAMS.rush.vote}=${encodeURIComponent(voteId)}`;
}

/** Each page's title is the shared word the phone shows for it too (#6671). */
export const SHELL_PAGES: readonly ShellPage[] = [
  {
    path: CHAT_PATH,
    title: SHELL_WORDS.chat,
    row: null,
    closes: false,
    reads: { none: "the shell already holds them" },
  },
  {
    path: PLACE_PATHS.messages,
    title: SHELL_PLACE_NAMES.messages,
    row: "messages",
    closes: false,
    reads: { none: "the shell already holds them" },
  },
  {
    path: PAGE_PATHS.councilCalendar,
    title: SHELL_PLACE_NAMES.calendar,
    row: "council-calendar",
    closes: true,
    reads: "councilCalendar",
  },
  {
    path: PAGE_PATHS.councilRecruitment,
    title: SHELL_PLACE_NAMES.recruitment,
    row: "council-recruitment",
    closes: true,
    reads: { none: "each read is logged as someone looking" },
  },
  {
    path: PAGE_PATHS.chapters,
    title: COUNCIL_CHAPTERS_COPY.title,
    row: "chapters",
    closes: true,
    reads: "councilChapters",
  },
  {
    path: PLACE_PATHS.calendar,
    title: SHELL_PLACE_NAMES.calendar,
    row: "calendar",
    closes: true,
    reads: "calendar",
  },
  {
    path: PLACE_PATHS.resources,
    title: SHELL_PLACE_NAMES.resources,
    row: "resources",
    closes: true,
    reads: "resources",
  },
  // Backwork's bulk upload (3C13, #7305), under the Resources row:
  // `/backwork` itself is Resources' Backwork view.
  {
    path: "/backwork/upload",
    title: SHELL_WORDS.uploadBackwork,
    row: "resources",
    closes: true,
    reads: { none: "it opens on what this device holds" },
  },
  {
    path: PLACE_PATHS.directory,
    title: SHELL_PLACE_NAMES.directory,
    row: "more",
    closes: true,
    reads: "directory",
  },
  {
    path: PLACE_PATHS.recruitment,
    title: SHELL_PLACE_NAMES.recruitment,
    row: "more",
    closes: true,
    reads: "recruitment",
  },
  {
    path: PLACE_PATHS.photos,
    title: SHELL_PLACE_NAMES.photos,
    row: "more",
    closes: true,
    reads: "photos",
  },
  {
    path: PAGE_PATHS.profile,
    title: SHELL_WORDS.profile,
    row: null,
    closes: true,
    reads: "profile",
  },
  {
    path: PAGE_PATHS.settings,
    title: SHELL_WORDS.settings,
    row: null,
    closes: true,
    reads: { none: "its own window loads them" },
  },
  // The window's pages, by their route: a page of either group is named in
  // the window's own list (`settings-pages.ts` in `@repo/hooks`).
  {
    path: "/settings/[page]",
    title: SHELL_WORDS.settings,
    row: null,
    closes: true,
    reads: { none: "its own window loads them" },
  },
  {
    path: PLACE_PATHS.chapterSettings,
    title: SHELL_PLACE_NAMES.chapterSettings,
    row: null,
    closes: true,
    reads: { none: "its own window loads them" },
  },
  {
    path: "/settings/chapter/[page]",
    title: SHELL_PLACE_NAMES.chapterSettings,
    row: null,
    closes: true,
    reads: { none: "its own window loads them" },
  },
  {
    path: PAGE_PATHS.appearance,
    title: SHELL_WORDS.appearance,
    row: null,
    closes: true,
    reads: { none: "its own window loads them" },
  },
  {
    path: PAGE_PATHS.whatsNew,
    title: SHELL_WORDS.whatsNew,
    row: null,
    closes: true,
    reads: { none: "it is drawn from the app" },
  },
  {
    path: PAGE_PATHS.suggestions,
    title: SUGGESTION_WORDS.title,
    row: null,
    closes: true,
    reads: "suggestions",
  },
  {
    path: PAGE_PATHS.serviceReview,
    title: SHELL_WORDS.serviceReview,
    row: null,
    closes: true,
    reads: { none: "only the few who review open it" },
  },
  {
    path: PAGE_PATHS.channelReports,
    title: SHELL_WORDS.reports,
    row: null,
    closes: true,
    reads: { none: "only the few who review open it" },
  },
  {
    path: PAGE_PATHS.setup,
    title: SHELL_WORDS.setup,
    row: null,
    closes: true,
    reads: { none: "the shell already holds them" },
  },
];

/**
 * The page a path belongs to: itself, or the page it sits under. Where two
 * pages hold it (`/settings` and `/settings/appearance`), the nearer one.
 */
export function shellPageFor(pathname: string): ShellPage | null {
  return SHELL_PAGES.reduce<ShellPage | null>(
    (nearest, page) =>
      (pathname === page.path || pathname.startsWith(`${page.path}/`)) &&
      page.path.length > (nearest?.path.length ?? 0)
        ? page
        : nearest,
    null,
  );
}

/**
 * Whether a page draws itself from what this browser kept while the access
 * check is still out (#8691): the conversations and the Calendar, whose rows
 * are kept, Settings, whose list comes from the kept permissions (#9423), and
 * the first page of Resources and of Photos, whose names are. Any other page
 * shows its loading shape until the check passes.
 */
export function drawsBeforeCheck(page: ShellPage | null): boolean {
  return (
    page?.path === CHAT_PATH ||
    page?.path === PLACE_PATHS.messages ||
    page?.path === PLACE_PATHS.calendar ||
    page?.path === PLACE_PATHS.resources ||
    page?.path === PLACE_PATHS.photos ||
    (page !== null && isSettingsPath(page.path))
  );
}

/** A page by its own address. Throws for one the table doesn't name. */
export function shellPage(path: string): ShellPage {
  const page = SHELL_PAGES.find((entry) => entry.path === path);
  if (!page) throw new Error(`${path} is not one of the shell's pages`);
  return page;
}
