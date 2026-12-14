import { NEW_ACTION_LABELS } from "@repo/validation";
import { BACKWORK_WORDS } from "./backwork-view";
import type { FilterRow } from "./filter-rows";
import type { ResourceViewer } from "./resource-menu";
import {
  minutesFilterRow,
  type MinutesList,
  type MinutesListFilter,
} from "./resources-minutes";
import { RESOURCES_WORDS } from "./resources-view";

/**
 * What Resources' page (web) and screen (the phone) decide above their
 * drawing, worked out once: the view switch's words, who sees Upload, and
 * the Minutes folder's filter.
 */

/** Resources' two views (`resourcesViews` says which a member has). */
export type ResourcesView = "documents" | "backwork";

/** The view switch's options, for the views this member has. */
export function resourcesViewOptions(views: readonly ResourcesView[]) {
  const labels: Record<ResourcesView, string> = {
    documents: RESOURCES_WORDS.documents,
    backwork: RESOURCES_WORDS.backwork,
  };
  return views.map((value) => ({ value, label: labels[value] }));
}

/** Upload shows for whoever may upload documents or manages them. */
export function mayUploadDocuments(viewer: ResourceViewer): boolean {
  return viewer.uploads || viewer.manages;
}

/**
 * The Minutes folder's filter (All | Chapter | Exec | Committees, R7Find)
 * for the header's Filter and its chips; none anywhere but the Minutes
 * folder.
 */
export function minutesFilterRows(
  list: MinutesList | null,
  value: MinutesListFilter,
  onChange: (value: MinutesListFilter) => void,
): FilterRow[] {
  return list ? [minutesFilterRow({ counts: list.counts, value, onChange })] : [];
}


/** What Resources' header offers beside Upload (#7900). */
export type ResourcesHeaderAction = "new-folder" | "new-minutes" | "clean-up";

/** Each header action's words, the same on both apps. */
export const RESOURCES_HEADER_LABELS: Record<ResourcesHeaderAction, string> = {
  "new-folder": RESOURCES_WORDS.newFolder,
  "new-minutes": NEW_ACTION_LABELS.newMinutes,
  "clean-up": BACKWORK_WORDS.cleanUp,
};

/**
 * The header's actions for this member, where they stand (#7900): what's
 * new first (New folder at the top for whoever manages documents, New
 * minutes at the top and in the Minutes folder for whoever may start
 * them, the rule New reads), and Backwork's clean-up for its admin, rare,
 * last. One action is drawn as its own symbol button, two or more as the
 * header's "..." (`resourcesHeaderShape`), so nobody meets a menu holding a
 * single row (Paul, 2026-12-14).
 */
export function resourcesHeaderActions({
  view,
  manages,
  atTop,
  inMinutes,
  mayStartMinutes,
  backworkAdmin,
}: {
  view: ResourcesView;
  /** `chapter_docs:manage`. */
  manages: boolean;
  /** Documents' top, no folder stepped into. */
  atTop: boolean;
  /** The Minutes folder or a series in it. */
  inMinutes: boolean;
  /** `availableNewActions` includes New minutes. */
  mayStartMinutes: boolean;
  /** `backworkViewer(...).admin`. */
  backworkAdmin: boolean;
}): ResourcesHeaderAction[] {
  if (view === "backwork") return backworkAdmin ? ["clean-up"] : [];
  const actions: ResourcesHeaderAction[] = [];
  if (manages && atTop) actions.push("new-folder");
  if (mayStartMinutes && (atTop || inMinutes)) actions.push("new-minutes");
  return actions;
}

/** How the header draws its actions: nothing, one button, or a menu. */
export function resourcesHeaderShape(
  actions: readonly ResourcesHeaderAction[],
): "none" | "button" | "menu" {
  if (actions.length === 0) return "none";
  return actions.length === 1 ? "button" : "menu";
}

/**
 * The actions as a menu's entries, the rare clean-up last under a line.
 * `entry` draws one in the app's kit.
 */
export function resourcesHeaderEntries<Entry>(
  actions: readonly ResourcesHeaderAction[],
  entry: (action: ResourcesHeaderAction, label: string) => Entry,
): (Entry | "separator")[] {
  const entries: (Entry | "separator")[] = [];
  for (const action of actions) {
    if (action === "clean-up" && entries.length > 0) entries.push("separator");
    entries.push(entry(action, RESOURCES_HEADER_LABELS[action]));
  }
  return entries;
}
