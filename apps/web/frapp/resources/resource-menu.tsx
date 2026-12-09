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
  RESOURCE_MENU_GROUP,
  driveFolderUrl,
  fileMenu,
  folderMenu,
  menuFolderOf,
  resourcePlaceOf,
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
import { WEB_ADDRESS_PARAMS, documentWebHref } from "@repo/validation";
import { PLACE_PATHS } from "../shell/pages";
import type { MenuEntry } from "../ui/menu";
import { toastLine } from "../root/toast-bridge";
import { copyText } from "../ui/copy";
import { toast } from "../ui/toast";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  RenameResourceDialog,
  type ResourceTarget,
} from "./resource-dialogs";
import { folderPath, minutesPath, todaysPage } from "./resource-paths";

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

/** The shared rows as the kit's entries, a line between groups. */
export function menuEntries(
  rows: readonly ResourceMenuRow[],
  act: (action: ResourceMenuAction) => void,
): MenuEntry[] {
  const entries: MenuEntry[] = [];
  let group: number | null = null;
  for (const row of rows) {
    const at = RESOURCE_MENU_GROUP[row.action];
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

/** Copies an address in Frapp, whole, and says so. */
function copyLink(path: string) {
  copyText(
    `${window.location.origin}${path}`,
    RESOURCES_WORDS.linkCopied,
    RESOURCES_WORDS.copyFailed,
  );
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
 * (3C9). A file opens in the new look's viewer (3C7, #7299), and minutes
 * their meeting's page until 3B builds its own.
 */
export function useResourceMenu(
  data: ResourcesData,
  /** The place the page stands in: deleting it steps out of it. */
  standingKey: string | null,
  /** The file the viewer has open: deleting it steps back to its folder. */
  openFileId: string | null = null,
) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const fetchUrl = useDocumentDownloadUrl();
  const setPin = useSetDocumentPin();

  // The saved link; a server from before it has only the inline one, which
  // Download opens instead (`chapter-docs.md` § Two links).
  const savedUrl = async (doc: ResourceDocumentRow): Promise<string | null> => {
    const read = await fetchUrl.mutateAsync(doc.id);
    return selectForcedDownloadUrl(read) ?? selectDownloadUrl(read);
  };

  // A file opens in the viewer at its own address (3C7, `resource-file.tsx`):
  // it reads the file through its inline link and never loads that link as
  // a page (`chapter-docs.md` § Two links), which a bare new tab would.
  const openFile = (doc: ResourceDocumentRow) => {
    router.push(
      doc.meeting_id ? minutesPath(doc.meeting_id) : documentWebHref(doc.id),
    );
  };

  const download = (doc: ResourceDocumentRow) => {
    savedUrl(doc).then(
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
    /** The file is open already: its menu leaves Open out (R4File). */
    options?: { opened?: boolean },
  ): MenuEntry[] => {
    const rows = fileMenu(doc, {
      folder: menuFolderOf(index, doc),
      folders: data.folderRows,
      viewer: data.viewer,
    }).filter((row) => !(options?.opened && row.action === "open"));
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
        case "access":
          // Today's Who can see, open on the file, until 3C9.
          router.push(
            todaysPage(PLACE_PATHS.resources, {
              [WEB_ADDRESS_PARAMS.documents.access]: doc.id,
            }),
          );
          return;
        default:
          // Upload a new version and Move: today's page, open on the file,
          // until 3C6 builds them here.
          router.push(todaysPage(documentWebHref(doc.id)));
      }
    });
  };

  const folderEntries = (place: ResourcesPlace): MenuEntry[] => {
    const folder = place.folder;
    return menuEntries(folderMenu(folder), (action) => {
      switch (action) {
        case "open":
          router.push(folderPath(folder?.name ?? place.key));
          return;
        case "open-in-drive":
          if (folder?.drive_folder_id) {
            openTab(driveFolderUrl(folder.drive_folder_id));
          }
          return;
        case "copy-link":
          // By its full name, which today's page opens too: most of the
          // chapter is still on it. The new page reads either.
          copyLink(folderPath(folder?.name ?? place.key));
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
        onDeletedFile={(doc) => {
          if (doc.id !== openFileId) return;
          const place = data.index ? resourcePlaceOf(data.index, doc) : null;
          router.replace(folderPath(place?.folder?.name ?? place?.key ?? null));
        }}
        onDeletedPlace={(place) => {
          // Deleting the folder the page stands in steps out of it.
          if (place.key === standingKey) {
            const parent = place.parent;
            router.replace(folderPath(parent?.folder?.name ?? parent?.key ?? null));
          }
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

  return { fileEntries, folderEntries, openFile, download, dialogs };
}
