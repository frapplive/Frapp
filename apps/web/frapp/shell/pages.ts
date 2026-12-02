import type { ShellPlace } from "@repo/validation";

/**
 * The new shell's pages: every page the shell opens, with the name its
 * header shows, the sidebar row it lights, and whether it can close.
 *
 * It is the one table the sidebar, the placeholders and the two route walks
 * read (`components/layout/every-page-has-a-way-back.spec.ts`), so a page
 * can't join the new tree without saying where it is in the app and how a
 * member gets back from it (rulebook § 8).
 *
 * A page keeps today's address until the flip decides otherwise
 * (`spec/ui/cutover.md`), so Calendar is at `/events`, Resources at
 * `/documents`, the Directory at `/members` and Recruitment at `/rush`.
 */

/** The sidebar's own rows (Paul, 2026-11-30: More holds Directory and Recruitment). */
export type ShellRowId = "messages" | "calendar" | "resources" | "more";

export type ShellPage = {
  /** The address a member sees, without the `/x` the new tree lives under. */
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
};

export const CHAT_PATH = "/chat";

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
  chapterSettings: "/settings",
} as const satisfies Record<ShellPlace, string>;

export const SHELL_PAGES: readonly ShellPage[] = [
  { path: CHAT_PATH, title: "Chat", row: null, closes: false },
  { path: "/messages", title: "Messages", row: "messages", closes: false },
  { path: "/events", title: "Calendar", row: "calendar", closes: true },
  { path: "/documents", title: "Resources", row: "resources", closes: true },
  { path: "/members", title: "Directory", row: "more", closes: true },
  { path: "/rush", title: "Recruitment", row: "more", closes: true },
  { path: "/ask", title: "Frapp Intelligence", row: null, closes: true },
  { path: "/profile", title: "Profile", row: null, closes: true },
  { path: "/settings", title: "Settings", row: null, closes: true },
  { path: "/whats-new", title: "What's new", row: null, closes: true },
];

/** The page a path belongs to: itself, or the page it sits under. */
export function shellPageFor(pathname: string): ShellPage | null {
  return (
    SHELL_PAGES.find(
      (page) => pathname === page.path || pathname.startsWith(`${page.path}/`),
    ) ?? null
  );
}

/** A page by its own address. Throws for one the table doesn't name. */
export function shellPage(path: string): ShellPage {
  const page = SHELL_PAGES.find((entry) => entry.path === path);
  if (!page) throw new Error(`${path} is not one of the shell's pages`);
  return page;
}
