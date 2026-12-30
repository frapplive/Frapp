"use client";

import { createContext, useContext } from "react";
import { useGateOpen } from "./kept-gate";
import type { KeptAlbum, KeptDocuments } from "./kept-lists";
import type { DocumentStarIds } from "./use-documents";

/**
 * What a device keeps of the shell between visits, so a return visit draws
 * the member's own app while the access check is still out (#8691): the kept
 * rows as both apps offer them to what draws. Which reads are kept, and how
 * much of each: `kept-shell-parts.ts`. What may be kept, and why the rest
 * isn't: `spec/ui/resilience/caching.md` § Shell cache.
 *
 * Read, never seeded: nothing here goes into the query cache, so nothing that
 * decides (the gate, a redirect, an editor) can act on a kept answer. The one
 * exception is whether the space is a chapter or a council, which never
 * changes (`useTenantKind`).
 */

export type KeptShellPartName =
  | "roster"
  | "permissions"
  | "chapter"
  | "events"
  | "tasks"
  | "roles"
  | "categories"
  | "arrangement"
  | "ai"
  | "documents"
  | "stars"
  | "albums";

/**
 * The row that says the gate opened the app for this member and chapter, the
 * last time it was asked. Written by the gate, never from a read.
 */
export const KEPT_OPEN_PART = "open";

/**
 * The row that says how tall the sections over the channel list were
 * (`home-places.ts`). Written by what draws them, never from a read.
 */
export const KEPT_HOME_PART = "home";

/**
 * The row that says how tall the last meeting was on Resources' first page,
 * which holds its place while it loads. Written by what draws it.
 */
export const KEPT_LAST_MEETING_PART = "last-meeting";

/** The tallest a held place may be: anything over it is no height. */
const TALLEST_PLACE = 2_000;

const isHeight = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= TALLEST_PLACE;

/** A section over the channel list that holds its place (`home-places.ts`). */
export type HomePart = "setup" | "now" | "needs-you" | "ask";

/** Each section's height, 0 for one that had nothing to show. */
export type HomeHeights = Partial<Record<HomePart, number>>;

export const HOME_PARTS: readonly HomePart[] = [
  "setup",
  "now",
  "needs-you",
  "ask",
];

/** The heights that are heights. */
function keptHeights(value: unknown): HomeHeights | null {
  if (!value || typeof value !== "object") return null;
  const heights: HomeHeights = {};
  for (const part of HOME_PARTS) {
    const height = (value as Record<string, unknown>)[part];
    if (isHeight(height)) heights[part] = height;
  }
  return heights;
}

/** The rows that keep something other than a read's answer. */
export type KeptOwnPart =
  typeof KEPT_OPEN_PART | typeof KEPT_HOME_PART | typeof KEPT_LAST_MEETING_PART;

/** The chapter as the shell draws it. Nothing about what it pays. */
export type KeptChapter = {
  name: string;
  logo_url?: string | null;
  branding?: Record<string, unknown> | null;
  theme_palette?: Record<string, unknown> | null;
  enabled_modules?: Record<string, boolean> | null;
  kind?: unknown;
  /** A council's recruitment model; `null` for a chapter. */
  recruitment_model?: unknown;
  university?: string | null;
  accent_color?: string | null;
  /** Everything outside chat is read only, so New offers none of it. */
  chat_only?: boolean;
};

/** A channel category as the channel list heads its sections. */
type KeptCategory = { id: string; name: string; display_order: number };

/** The member's own arrangement of the channel list. */
type KeptArrangement = {
  pinned_channel_ids: string[];
  collapsed_sections: string[];
  unread_only: boolean;
  hide_muted: boolean;
};

/** The kept rows of one member and chapter, for drawing only. */
export interface KeptShell {
  /** The gate opened the app here last time. */
  open: boolean;
  /** The member's own `users.id`, name and photo. */
  me: KeptMe | null;
  permissions: readonly string[] | null;
  chapter: KeptChapter | null;
  events: readonly unknown[] | null;
  tasks: readonly unknown[] | null;
  roleIds: readonly string[] | null;
  categories: readonly KeptCategory[] | null;
  arrangement: KeptArrangement | null;
  /** Whether the server had AI. */
  ai: boolean | null;
  home: HomeHeights | null;
  /** The names on Resources' first page, and the member's stars. */
  documents: KeptDocuments | null;
  stars: DocumentStarIds | null;
  albums: readonly KeptAlbum[] | null;
  /** 0 for a page with no last meeting on it. */
  lastMeeting: number | null;
}

export interface KeptMe {
  id: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

/** The kept rows by part, as each app's storage read them back. */
export function keptShellFrom(
  row: (part: KeptShellPartName | KeptOwnPart) => unknown,
  me: KeptMe | null,
): KeptShell {
  const list = (value: unknown) =>
    Array.isArray(value) ? (value as unknown[]) : null;
  const ai = row("ai");
  const lastMeeting = row(KEPT_LAST_MEETING_PART);
  return {
    open: row(KEPT_OPEN_PART) === true,
    me,
    permissions: list(row("permissions")) as readonly string[] | null,
    chapter: (row("chapter") as KeptChapter | undefined) ?? null,
    events: list(row("events")),
    tasks: list(row("tasks")),
    roleIds: list(row("roles")) as readonly string[] | null,
    categories: list(row("categories")) as readonly KeptCategory[] | null,
    arrangement: (row("arrangement") as KeptArrangement | undefined) ?? null,
    ai: typeof ai === "boolean" ? ai : null,
    home: keptHeights(row(KEPT_HOME_PART)),
    documents: (row("documents") as KeptDocuments | undefined) ?? null,
    stars: (row("stars") as DocumentStarIds | undefined) ?? null,
    albums: list(row("albums")) as KeptShell["albums"],
    lastMeeting: isHeight(lastMeeting) ? lastMeeting : null,
  };
}

const KeptShellContext = createContext<KeptShell | null>(null);

/** Offers a device's kept rows to what draws from them. */
export const KeptShellContextProvider = KeptShellContext.Provider;

/**
 * What this device kept for the signed-in member's chapter, or null. For
 * drawing only, and only while the live read is out: a caller shows it in
 * place of a skeleton and drops it by `useWhileOut`.
 */
export function useKeptShell(): KeptShell | null {
  return useContext(KeptShellContext);
}

/**
 * `kept` while `query` is still out, and nothing once it answered or failed.
 * While the gate still draws the app from its saved copy, a failed read is
 * still out: the gate says the failure and asks again, and the rows stay.
 */
export function useWhileOut<T>(
  query: { data: unknown; isError: boolean },
  kept: T | null | undefined,
): T | undefined {
  const gateOpen = useGateOpen();
  return query.data === undefined && !(query.isError && gateOpen)
    ? (kept ?? undefined)
    : undefined;
}
