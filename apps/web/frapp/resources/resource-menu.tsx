"use client";

import {
  ArrowUpRight,
  Download,
  FolderInput,
  FolderPlus,
  Info,
  Link,
  Maximize2,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  Triangle,
  Upload,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  RESOURCES_WORDS,
  fileMenu,
  folderMenu,
  menuFolderOf,
  selectDownloadUrl,
  selectForcedDownloadUrl,
  useDocumentDownloadUrl,
  useSetDocumentPin,
  type ResourceDocumentRow,
  type ResourceMenuAction,
  type ResourceMenuRow,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import { documentWebHref } from "@repo/validation";
import type { MenuEntry } from "../ui/menu";
import { toastLine } from "../root/toast-bridge";
import { toast } from "../ui/toast";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  RenameResourceDialog,
  type ResourceTarget,
} from "./resource-dialogs";
import {
  driveFolderUrl,
  folderPath,
  minutesPath,
  todaysPage,
} from "./resource-paths";

/** Each row's symbol (R4Menus). */
const ICONS: Record<ResourceMenuAction, ReactNode> = {
  open: <Maximize2 />,
  "open-in-drive": <Triangle />,
  download: <Download />,
  "copy-link": <Link />,
  details: <Info />,
  "new-version": <Upload />,
  "new-folder": <FolderPlus />,
  "upload-here": <Upload />,
  rename: <Pencil />,
  move: <FolderInput />,
  pin: <Pin />,
  unpin: <PinOff />,
  access: <Users />,
  delete: <Trash2 />,
};

/**
 * The menu's groups, ruled apart as R4Menus draws them: reading the thing,
 * changing it, who sees it, and Delete last.
 */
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
      icon: ICONS[row.action],
      onSelect: () => act(row.action),
      trailing:
        row.action === "open-in-drive" ? <ArrowUpRight aria-hidden /> : undefined,
      danger: row.destructive,
    });
  }
  return entries;
}

/** Copies an address to the clipboard and says so, or says it couldn't. */
function copyLink(path: string) {
  void (async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      toast({ line: RESOURCES_WORDS.linkCopied });
    } catch {
      toast({ line: RESOURCES_WORDS.copyFailed });
    }
  })();
}

/** Opens a page in a new tab, out of Frapp's reach. */
function openTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

type Dialog =
  | { kind: "rename" | "delete"; target: ResourceTarget }
  | { kind: "details"; doc: ResourceDocumentRow }
  | null;

/**
 * Resources' one menu on web (3C5, #7297; R4Menus): the rows `fileMenu` and
 * `folderMenu` list, nothing added and nothing greyed, each doing its job.
 * Right click and a row's "..." open the same entries.
 *
 * What the new look hasn't built yet opens today's page at the thing:
 * Upload a new version, New folder, Upload here and Move (3C6), Who can see
 * (3C9). A file opens its own signed link in a new tab until the viewer
 * (3C7), and minutes their meeting's page until 3B builds its own.
 */
export function useResourceMenu(data: ResourcesData) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const fetchUrl = useDocumentDownloadUrl();
  const setPin = useSetDocumentPin();

  const fileUrl = async (
    doc: ResourceDocumentRow,
    forced: boolean,
  ): Promise<string | null> => {
    const read = await fetchUrl.mutateAsync(doc.id);
    return forced
      ? (selectForcedDownloadUrl(read) ?? selectDownloadUrl(read))
      : selectDownloadUrl(read);
  };

  const openFile = (doc: ResourceDocumentRow) => {
    if (doc.meeting_id) {
      router.push(minutesPath(doc.meeting_id));
      return;
    }
    // The tab opens on the press, which a browser allows, and is pointed at
    // the file once its link is signed.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    fileUrl(doc, false).then(
      (url) => {
        if (url && tab) tab.location.href = url;
        else {
          tab?.close();
          toast({ line: RESOURCES_WORDS.cantOpen });
        }
      },
      (error: unknown) => {
        tab?.close();
        toast({ line: toastLine(RESOURCES_WORDS.cantOpen, errorCopy(error)) });
      },
    );
  };

  const download = (doc: ResourceDocumentRow) => {
    fileUrl(doc, true).then(
      (url) => {
        if (!url) {
          toast({ line: RESOURCES_WORDS.cantDownload });
          return;
        }
        const link = document.createElement("a");
        link.href = url;
        link.rel = "noopener";
        link.click();
      },
      (error: unknown) =>
        toast({ line: toastLine(RESOURCES_WORDS.cantDownload, errorCopy(error)) }),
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
            line: pinned
              ? RESOURCES_WORDS.pinnedDone
              : RESOURCES_WORDS.unpinned,
          }),
        onError: (error) =>
          toast({ line: toastLine(RESOURCES_WORDS.cantPin, errorCopy(error)) }),
      },
    );

  const fileEntries = (
    index: ResourcesIndex,
    doc: ResourceDocumentRow,
  ): MenuEntry[] => {
    const rows = fileMenu(doc, {
      folder: menuFolderOf(index, doc),
      folders: data.folderRows,
      viewer: data.viewer,
    });
    return menuEntries(rows, (action) => {
      switch (action) {
        case "open":
          openFile(doc);
          return;
        case "open-in-drive":
          if (doc.drive_url) openTab(doc.drive_url);
          return;
        case "download":
          download(doc);
          return;
        case "copy-link":
          copyLink(
            doc.meeting_id ? minutesPath(doc.meeting_id) : documentWebHref(doc.id),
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
          // Upload a new version, Move and Who can see: today's page, open
          // on the file, until 3C6 and 3C9 build them here.
          router.push(todaysPage(documentWebHref(doc.id)));
      }
    });
  };

  const folderEntries = (place: ResourcesPlace): MenuEntry[] => {
    const folder = place.folder;
    return menuEntries(folderMenu(folder), (action) => {
      switch (action) {
        case "open":
          router.push(folderPath(place.key));
          return;
        case "open-in-drive":
          if (folder?.drive_folder_id) {
            openTab(driveFolderUrl(folder.drive_folder_id));
          }
          return;
        case "copy-link":
          copyLink(folderPath(place.key));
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
          // New folder, Upload here and Who can see and edit: today's page,
          // open on the folder, until 3C6 and 3C9 build them here.
          if (folder) {
            router.push(
              todaysPage(
                `/documents?folder=${encodeURIComponent(folder.name)}`,
                action === "upload-here" ? { panel: "upload" } : undefined,
              ),
            );
          }
      }
    });
  };

  const dialogs = (
    <>
      <RenameResourceDialog
        target={dialog?.kind === "rename" ? dialog.target : null}
        onClose={() => setDialog(null)}
      />
      <DeleteResourceDialog
        target={dialog?.kind === "delete" ? dialog.target : null}
        onClose={() => setDialog(null)}
        onDeletedPlace={(place) =>
          // Deleting the folder you are standing in steps out of it.
          router.replace(folderPath(place.parent?.key ?? null))
        }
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
