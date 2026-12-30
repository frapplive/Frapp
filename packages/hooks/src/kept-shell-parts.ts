import type { QueryKey } from "@tanstack/react-query";
import { pickFields } from "./kept-rows";
import type { KeptShellPartName } from "./kept-shell";
import { aiAvailableFrom, aiConsentKey, type AiConsentState } from "./use-ai";
import { accessibleChaptersKey, currentChapterQueryKey } from "./use-chapters";
import { categoriesQueryKey } from "./use-chat";
import { chatSidebarKeys } from "./use-chat-sidebar";
import { eventsQueryKey, keptEventList } from "./use-events";
import { rosterQueryKey } from "./use-members";
import { keptAlbums, keptDocuments, keptStars } from "./kept-lists";
import { keptCalendarTasks } from "./kept-tasks";
import { documentStarsKey, documentsSummaryKey } from "./use-documents";
import { photoAlbumsKey } from "./use-photo-albums";
import { taskKeys } from "./use-tasks";
import { myPermissionsQueryKey } from "./use-user";

/**
 * The reads a device keeps for its next visit (`kept-shell.ts`), one list for
 * web's shell cache (`apps/web/lib/shell-cache/`) and the phone's kept rows
 * (`apps/mobile/lib/launch/kept-shell.ts`), which each bring their own
 * storage.
 */

/** One read whose last answer is kept. */
export interface KeptShellPart {
  name: KeptShellPartName;
  /** The key the reading hook uses, for this chapter. */
  key: (chapterId: string) => QueryKey;
  /**
   * The part of the answer worth keeping, or undefined for none.
   * `viewerId` is the member's `users.id`, once it is known.
   */
  keep: (data: unknown, chapterId: string, viewerId: string | null) => unknown;
}

export const KEPT_CHAPTER_FIELDS = [
  "name",
  "logo_url",
  "branding",
  "theme_palette",
  "enabled_modules",
  "kind",
  "recruitment_model",
  // What its card in the phone's Chapter settings says, and its color.
  "university",
  "accent_color",
] as const;

function keptChapter(data: unknown): unknown {
  const row = pickFields(data, KEPT_CHAPTER_FIELDS);
  return typeof row?.name === "string" ? row : undefined;
}

/** The member's own roles in this chapter, which decide what is theirs on the Calendar. */
function keptRoles(data: unknown, chapterId: string): unknown {
  if (!Array.isArray(data)) return undefined;
  const membership = (
    data as { chapter_id?: unknown; role_ids?: unknown }[]
  ).find((row) => row?.chapter_id === chapterId);
  return Array.isArray(membership?.role_ids) ? membership.role_ids : undefined;
}

export const KEPT_CATEGORY_FIELDS = ["id", "name", "display_order"] as const;

export const KEPT_ARRANGEMENT_FIELDS = [
  "pinned_channel_ids",
  "collapsed_sections",
  "unread_only",
  "hide_muted",
] as const;

/** Headings only: not who may see or post, which decide things. */
function keptCategories(data: unknown): unknown {
  if (!Array.isArray(data)) return undefined;
  return data.map(
    (row: unknown) => pickFields(row, KEPT_CATEGORY_FIELDS) ?? {},
  );
}

function keptArrangement(data: unknown): unknown {
  const row = pickFields(data, KEPT_ARRANGEMENT_FIELDS);
  return Array.isArray(row?.pinned_channel_ids) &&
    Array.isArray(row.collapsed_sections)
    ? row
    : undefined;
}

export const KEPT_SHELL_PARTS: readonly KeptShellPart[] = [
  {
    name: "roster",
    key: rosterQueryKey,
    keep: (data) => (Array.isArray(data) ? data : undefined),
  },
  {
    name: "permissions",
    key: myPermissionsQueryKey,
    keep: (data) => {
      const list = (data as { permissions?: unknown } | null)?.permissions;
      return Array.isArray(list) ? list : undefined;
    },
  },
  { name: "chapter", key: currentChapterQueryKey, keep: keptChapter },
  { name: "events", key: eventsQueryKey, keep: keptEventList },
  {
    name: "tasks",
    key: taskKeys.lists,
    keep: (data, _chapterId, viewerId) => keptCalendarTasks(data, viewerId),
  },
  { name: "roles", key: accessibleChaptersKey, keep: keptRoles },
  // The channel list's headings, and the member's own pins and folds, so the
  // kept channels stand where the live ones will.
  { name: "categories", key: categoriesQueryKey, keep: keptCategories },
  {
    name: "arrangement",
    key: (chapterId) => chatSidebarKeys.chapter(chapterId),
    keep: keptArrangement,
  },
  // Whether the server has AI, and not the member's answer to its sheet: it
  // decides whether Settings lists the Frapp Intelligence pages.
  {
    name: "ai",
    key: () => aiConsentKey,
    keep: (data) =>
      aiAvailableFrom({ data: data as AiConsentState | null | undefined }),
  },
  // The names Resources and Photos open on (`kept-lists.ts`).
  { name: "documents", key: documentsSummaryKey, keep: keptDocuments },
  { name: "stars", key: documentStarsKey, keep: keptStars },
  { name: "albums", key: photoAlbumsKey, keep: keptAlbums },
];
