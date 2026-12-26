import { NEW_ACTION_LABELS } from "@repo/validation";
import type { FilterRow } from "./filter-rows";
import {
  minutesFilterRow,
  type MinutesList,
  type MinutesListFilter,
} from "./resources-minutes";
import { RESOURCES_WORDS } from "./resources-view";

/**
 * What Resources' page (web) and screen (the phone) decide above their
 * drawing, worked out once: the header's actions and the Meetings page's
 * filter.
 */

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
  return list
    ? [minutesFilterRow({ counts: list.counts, value, onChange })]
    : [];
}

/** What Resources' header offers beside Upload (#7900). */
export type ResourcesHeaderAction = "new-folder" | "new-minutes";

/** Each header action's words, the same on both apps. */
export const RESOURCES_HEADER_LABELS: Record<ResourcesHeaderAction, string> = {
  "new-folder": RESOURCES_WORDS.newFolder,
  "new-minutes": NEW_ACTION_LABELS.newMinutes,
};

/**
 * The header's actions for this member, where they stand (#7900):
 * New folder at the top for whoever manages documents, and New minutes at
 * the top and in the Minutes folder for whoever may start them, the rule New
 * reads. One action is drawn as its own symbol button, two as the header's
 * "..." (`resourcesHeaderShape`), so nobody meets a menu holding a single
 * row (Paul, 2026-12-14).
 */
export function resourcesHeaderActions({
  manages,
  atTop,
  inMinutes,
  mayStartMinutes,
}: {
  /** `chapter_docs:manage`. */
  manages: boolean;
  /** Resources' own page, no folder stepped into. */
  atTop: boolean;
  /** The Minutes folder or a series in it. */
  inMinutes: boolean;
  /** `availableNewActions` includes New minutes. */
  mayStartMinutes: boolean;
}): ResourcesHeaderAction[] {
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

/** The actions as a menu's entries. `entry` draws one in the app's kit. */
export function resourcesHeaderEntries<Entry>(
  actions: readonly ResourcesHeaderAction[],
  entry: (action: ResourcesHeaderAction, label: string) => Entry,
): Entry[] {
  return actions.map((action) =>
    entry(action, RESOURCES_HEADER_LABELS[action]),
  );
}
