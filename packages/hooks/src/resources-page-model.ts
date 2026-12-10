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

