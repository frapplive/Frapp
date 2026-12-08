import { useState, type ReactNode } from "react";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  RESOURCES_WORDS,
  fileMenu,
  folderMenu,
  menuFolderOf,
  selectDownloadUrl,
  useDocumentDownloadUrl,
  useSetDocumentPin,
  type ResourceDocumentRow,
  type ResourceMenuAction,
  type ResourceMenuRow,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { documentWebHref, MINUTES_LINK_PATH_PREFIX } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { shareDocumentFile } from "@/lib/more/document-file";
import { asRoute } from "@/lib/href";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";
import { resourcesPath } from "../shell/places";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  RenameResourceDialog,
  type ResourceTarget,
} from "./resource-dialogs";

/** Each row's symbol (R4Phones2). */
const SYMBOLS: Record<ResourceMenuAction, SymbolName> = {
  open: "open",
  "open-in-drive": "drive",
  download: "share",
  "copy-link": "link",
  details: "details",
  "new-version": "upload",
  "new-folder": "newFolder",
  "upload-here": "upload",
  rename: "edit",
  move: "folder",
  pin: "pin",
  unpin: "pin",
  access: "people",
  delete: "delete",
};

/** The menu's groups, as web rules them apart (R4Menus). */
const GROUP_OF: Record<ResourceMenuAction, number> = {
  open: 0,
  "open-in-drive": 0,
  download: 0,
  "copy-link": 0,
  details: 0,
  "new-version": 1,
  "new-folder": 1,
  "upload-here": 1,
  rename: 1,
  move: 1,
  pin: 2,
  unpin: 2,
  access: 2,
  delete: 3,
};

/** The shared rows as the kit's entries, a line between groups. */
export function menuEntries(
  rows: readonly ResourceMenuRow[],
  act: (action: ResourceMenuAction) => void,
): MenuEntry[] {
  const entries: MenuEntry[] = [];
  let group: number | null = null;
  for (const row of rows) {
    const at = GROUP_OF[row.action];
    if (group !== null && at !== group) entries.push("separator");
    group = at;
    entries.push({
      label: row.label,
      icon: SYMBOLS[row.action],
      onSelect: () => act(row.action),
      opens: row.action === "open-in-drive" || undefined,
      danger: row.destructive,
    });
  }
  return entries;
}

/** A meeting's minutes: today's screen, until 3B builds its own. */
function openMinutes(meetingId: string) {
  router.push({ pathname: "/minutes-details", params: { id: meetingId } });
}

/** Today's Documents screen, for what the new look hasn't built yet. */
function openTodaysScreen() {
  router.push({ pathname: "/documents" });
}

function copyLink(path: string) {
  void Clipboard.setStringAsync(`${webAppOrigin()}${path}`).then(
    () => toast({ line: RESOURCES_WORDS.linkCopied }),
    () => toast({ line: RESOURCES_WORDS.copyFailed }),
  );
}

function openPage(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() =>
    toast({ line: RESOURCES_WORDS.cantOpen }),
  );
}

type Dialog =
  | { kind: "rename" | "delete"; target: ResourceTarget }
  | { kind: "details"; doc: ResourceDocumentRow }
  | null;

/**
 * Resources' one menu on the phone (3C5, #7297; R4Phones2): web's
 * `resources/resource-menu.tsx`, opened by a long press as a sheet headed
 * by the thing. A tap opens a file, so its sheet has no Open, and Download
 * is Save or share, which hands the file to the share sheet
 * (`fileMenu`'s `platform: "phone"`).
 *
 * A file opens its own signed link in the in-app browser until the viewer
 * (3C7), and minutes their meeting's screen until 3B builds its own. What
 * the new look hasn't built yet (Upload a new version, New folder, Upload
 * here, Move, Who can see) opens today's Documents screen.
 */
export function useResourceMenu(
  data: ResourcesData,
  /** The place this screen stands in: deleting it steps back out. */
  standingKey: string | null,
) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const fetchUrl = useDocumentDownloadUrl();
  const setPin = useSetDocumentPin();

  const openFile = (doc: ResourceDocumentRow) => {
    if (doc.meeting_id) {
      openMinutes(doc.meeting_id);
      return;
    }
    fetchUrl.mutateAsync(doc.id).then(
      (read) => {
        const url = selectDownloadUrl(read);
        if (url) openPage(url);
        else toast({ line: RESOURCES_WORDS.cantOpen });
      },
      (error: unknown) =>
        toast({ line: toastLine(RESOURCES_WORDS.cantOpen, errorCopy(error)) }),
    );
  };

  const saveOrShare = (doc: ResourceDocumentRow) => {
    fetchUrl
      .mutateAsync(doc.id)
      .then((read) => shareDocumentFile(doc.id, read, () => true))
      .then(
        (shared) => {
          if (!shared) toast({ line: RESOURCES_WORDS.cantDownload });
        },
        (error: unknown) =>
          toast({
            line: toastLine(RESOURCES_WORDS.cantDownload, errorCopy(error)),
          }),
      );
  };

  const pin = (
    target: { kind: "folder" | "document"; id: string },
    pinned: boolean,
  ) =>
    setPin.mutate(
      { target, pinned },
      {
        onSuccess: () =>
          toast({
            line: pinned ? RESOURCES_WORDS.pinnedDone : RESOURCES_WORDS.unpinned,
          }),
        onError: (error) =>
          toast({ line: toastLine(RESOURCES_WORDS.cantPin, errorCopy(error)) }),
      },
    );

  const fileEntries = (
    index: ResourcesIndex,
    doc: ResourceDocumentRow,
  ): MenuEntry[] =>
    menuEntries(
      fileMenu(doc, {
        folder: menuFolderOf(index, doc),
        folders: data.folderRows,
        viewer: data.viewer,
        platform: "phone",
      }),
      (action) => {
        switch (action) {
          case "open":
            openFile(doc);
            return;
          case "open-in-drive":
            if (doc.drive_url) openPage(doc.drive_url);
            return;
          case "download":
            saveOrShare(doc);
            return;
          case "copy-link":
            copyLink(
              doc.meeting_id
                ? `${MINUTES_LINK_PATH_PREFIX}${encodeURIComponent(doc.meeting_id)}`
                : documentWebHref(doc.id),
            );
            return;
          case "details":
            setDialog({ kind: "details", doc });
            return;
          case "pin":
          case "unpin":
            pin({ kind: "document", id: doc.id }, action === "pin");
            return;
          case "rename":
          case "delete":
            setDialog({ kind: action, target: { type: "file", doc } });
            return;
          default:
            openTodaysScreen();
        }
      },
    );

  const folderEntries = (place: ResourcesPlace): MenuEntry[] => {
    const folder = place.folder;
    return menuEntries(folderMenu(folder), (action) => {
      switch (action) {
        case "open":
          router.push(asRoute(resourcesPath(place.key)));
          return;
        case "open-in-drive":
          if (folder?.drive_folder_id) {
            openPage(
              `https://drive.google.com/drive/folders/${encodeURIComponent(folder.drive_folder_id)}`,
            );
          }
          return;
        case "copy-link":
          copyLink(
            `/documents?folder=${encodeURIComponent(place.key)}`,
          );
          return;
        case "pin":
        case "unpin":
          if (folder) pin({ kind: "folder", id: folder.id }, action === "pin");
          return;
        case "rename":
        case "delete":
          if (folder) {
            setDialog({ kind: action, target: { type: "folder", place } });
          }
          return;
        default:
          openTodaysScreen();
      }
    });
  };

  const dialogs: ReactNode = (
    <>
      <RenameResourceDialog
        target={dialog?.kind === "rename" ? dialog.target : null}
        onClose={() => setDialog(null)}
      />
      <DeleteResourceDialog
        target={dialog?.kind === "delete" ? dialog.target : null}
        onClose={() => setDialog(null)}
        onDeletedPlace={(place) => {
          // Deleting the folder this screen stands in steps out of it.
          if (place.key !== standingKey) return;
          if (router.canGoBack()) router.back();
          else router.replace(asRoute(resourcesPath(place.parent?.key ?? null)));
        }}
      />
      <ResourceDetails
        doc={dialog?.kind === "details" ? dialog.doc : null}
        index={data.index}
        audience={data.audience}
        onClose={() => setDialog(null)}
      />
    </>
  );

  return { fileEntries, folderEntries, openFile, dialogs };
}
