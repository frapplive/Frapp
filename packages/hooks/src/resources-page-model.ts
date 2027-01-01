import {
  NEW_ACTION_LABELS,
  availableNewActions,
  type ShellAccess,
} from "@repo/validation";
import { BACKWORK_UPLOAD_WORDS } from "./backwork-upload";
import { backworkViewer } from "./backwork-view";
import type { FilterRow } from "./filter-rows";
import {
  RESOURCE_MENU_LABELS,
  RESOURCE_MENU_SYMBOLS,
  mayUploadDocuments,
  type ResourceViewer,
} from "./resource-menu";
import { UPLOAD_WORDS } from "./resource-upload";
import {
  isMinutesPlace,
  minutesFilterRow,
  type MinutesList,
  type MinutesListFilter,
} from "./resources-minutes";
import {
  RESOURCES_WORDS,
  mayUploadHere,
  type ResourcesData,
  type ResourcesPlace,
} from "./resources-view";

/**
 * What Resources' page (web) and screen (the phone) decide above their
 * drawing, worked out once: what each heading and each page inside it adds,
 * and the Meetings page's filter.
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

/** What can be added on Resources' own page. */
type ResourcesAdd = "minutes" | "backwork" | "files" | "folder";

const ADDS = {
  minutes: {
    label: NEW_ACTION_LABELS.newMinutes,
    icon: "minutes",
    track: "Resources: new minutes",
  },
  backwork: {
    label: BACKWORK_UPLOAD_WORDS.title,
    icon: "upload",
    track: "Resources: upload backwork",
  },
  files: {
    label: RESOURCES_WORDS.uploadFiles,
    icon: "upload",
    track: "Resources: upload files",
  },
  folder: {
    label: RESOURCES_WORDS.newFolder,
    icon: "newFolder",
    track: "Resources: new folder",
  },
} as const satisfies Record<ResourcesAdd, object>;

/** Whether someone may start minutes: the rule New reads. */
export function startsMinutes(access: ShellAccess): boolean {
  return availableNewActions({
    permissions: access.permissions,
    enabledModules: access.enabledModules,
    council: access.kind === "council",
    chatOnly: access.chatOnly,
  }).includes("newMinutes");
}

/**
 * What the plus beside each heading of Resources' own page adds, for this
 * member: each heading adds its own kind, so nobody has to know where a file
 * will go first. One they can add nothing to has no plus.
 */
export function resourcesAdds(
  { viewer, access }: { viewer: ResourceViewer; access: ShellAccess },
  run: Record<ResourcesAdd, () => void>,
) {
  const adds = (kind: ResourcesAdd, may: boolean) =>
    may ? [{ ...ADDS[kind], onSelect: run[kind] }] : [];
  return {
    minutes: adds("minutes", startsMinutes(access)),
    backwork: adds(
      "backwork",
      backworkViewer(access.permissions).uploads && !access.chatOnly,
    ),
    files: [
      ...adds("files", mayUploadDocuments(viewer)),
      ...adds("folder", viewer.manages && !viewer.readOnly),
    ],
  };
}

export type ResourcesAdds = ReturnType<typeof resourcesAdds>;

/**
 * Whether this member may add files to a folder, before the library is in
 * too: what this device kept doesn't say who may add where, so until then
 * only someone who may add anywhere is taken to.
 */
function addsToFolder(
  place: ResourcesPlace,
  { index, viewer, buttonsFor }: ResourcesData,
): boolean {
  return index
    ? mayUploadHere(place, viewer)
    : place.folder !== null && mayUploadDocuments(buttonsFor);
}

/** What the plus beside a folder's name adds: files, straight into it. */
export function folderAdds(
  place: ResourcesPlace,
  data: ResourcesData,
  uploadTo: (folder: string | null) => void,
) {
  return {
    label: UPLOAD_WORDS.uploadHere(place.label),
    adds: addsToFolder(place, data)
      ? [
          {
            label: RESOURCE_MENU_LABELS["upload-here"],
            icon: RESOURCE_MENU_SYMBOLS["upload-here"],
            track: "Resource folder heading: upload",
            onSelect: () => uploadTo(place.folder?.name ?? null),
          },
        ]
      : [],
  };
}

/**
 * What a page inside Resources adds with its main button: minutes among the
 * meetings, for whoever may start them, and files to any other folder.
 * `place` is undefined while nothing says what the address names.
 */
export function resourcesPlaceAdds(
  place: ResourcesPlace | null | undefined,
  data: ResourcesData,
  access: ShellAccess,
): "minutes" | "files" | null {
  if (!place) {
    return place === undefined && mayUploadDocuments(data.buttonsFor)
      ? "files"
      : null;
  }
  if (isMinutesPlace(place) && startsMinutes(access)) return "minutes";
  return addsToFolder(place, data) ? "files" : null;
}
