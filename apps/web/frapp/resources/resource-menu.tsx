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
import { useRef, useState, type ReactNode } from "react";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  RESOURCES_WORDS,
  RESOURCE_MENU_GROUP,
  UPLOAD_WORDS,
  driveFolderUrl,
  fileMenu,
  folderMenu,
  menuFolderOf,
  minutesOpening,
  minutesOpeningWebHref,
  resourcePlaceOf,
  selectDownloadUrl,
  selectForcedDownloadUrl,
  useDocumentDownloadUrl,
  useMinutesMeetings,
  useReplaceDocumentFile,
  useRequestDocumentVersionUploadUrl,
  useSetDocumentPin,
  type ResourceDocumentRow,
  type ResourceMenuAction,
  type ResourceMenuRow,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import {
  inspectDocumentFile,
  putDocumentFile,
} from "@repo/hooks/document-file-upload";
import {
  acceptAttribute,
  documentWebHref,
  minutesWebHref,
} from "@repo/validation";
import type { MenuEntry } from "../ui/menu";
import { toastLine } from "../root/toast-bridge";
import { copyText } from "../ui/copy";
import { toast } from "../ui/toast";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  NewFolderDialog,
  RenameResourceDialog,
  type NewFolderTarget,
  type ResourceTarget,
} from "./resource-dialogs";
import { MoveResourceDialog } from "./resource-move";
import {
  accessPath,
  folderPath,
  uploadPath,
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
  | { kind: "move"; files: readonly ResourceDocumentRow[]; onMoved?: () => void }
  | { kind: "new-folder"; target: NewFolderTarget }
  | null;

/**
 * Resources' one menu on web (3C5, #7297; R4Menus): the rows `fileMenu` and
 * `folderMenu` list, nothing added and nothing greyed, each doing its job.
 * Right click and a row's "..." open the same entries.
 *
 * Each row is built here: Upload here opens the upload over the folder
 * and Who can see over the place (`uploadPath`, `accessPath`), New folder
 * and Move are dialogs, and Upload a new version picks the file and sends
 * it (3C6, #7298; 3C9, #7301). A file opens in the new look's viewer (3C7,
 * #7299), and minutes on their meeting's page (3C10, #7302;
 * `minutesOpening`). Copy link gives the minutes' own `/meetings/<id>`.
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
  const requestVersionUrl = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();
  // Which meeting each minutes row files, for where a press on it goes:
  // read only where some minutes are in the library.
  const minutesMeetings = useMinutesMeetings({
    enabled: !!data.index?.documents.some((doc) => doc.meeting_id),
  });
  const minutesById = minutesMeetings.byId;
  // Upload a new version: the file input, and the file it replaces.
  const versionInput = useRef<HTMLInputElement>(null);
  const versionOf = useRef<ResourceDocumentRow | null>(null);
  // One new version at a time: a second pick while one goes up would race
  // two replaces of the same file.
  const versioning = useRef(false);

  // The new version goes up as an upload does, then takes the file's place:
  // the same document, name, folder, list, pin and stars (#6055).
  const uploadVersion = async (doc: ResourceDocumentRow, file: File) => {
    if (versioning.current) return;
    const inspected = inspectDocumentFile(file);
    if (!inspected.ok) {
      toast({ line: toastLine(UPLOAD_WORDS.cantNewVersion, inspected.description) });
      return;
    }
    versioning.current = true;
    try {
      const storagePath = await putDocumentFile(file, inspected.contentType, () =>
        requestVersionUrl.mutateAsync({
          id: doc.id,
          filename: file.name,
          content_type: inspected.contentType,
          size_bytes: file.size,
        }),
      );
      await replaceFile.mutateAsync({
        id: doc.id,
        storage_path: storagePath,
        content_type: inspected.contentType,
        byte_size: file.size,
      });
      toast({ line: UPLOAD_WORDS.newVersionDone });
    } catch (error) {
      toast({
        line: toastLine(
          UPLOAD_WORDS.cantNewVersion,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      });
    } finally {
      versioning.current = false;
    }
  };

  // The saved link; a server from before it has only the inline one, which
  // Download opens instead (`chapter-docs.md` § Two links).
  const savedUrl = async (doc: ResourceDocumentRow): Promise<string | null> => {
    const read = await fetchUrl.mutateAsync(doc.id);
    return selectForcedDownloadUrl(read) ?? selectDownloadUrl(read);
  };

  // A file opens in the viewer at its own address (3C7, `resource-file.tsx`):
  // it reads the file through its inline link and never loads that link as
  // a page (`chapter-docs.md` § Two links), which a bare new tab would.
  const fileHref = (doc: ResourceDocumentRow) =>
    doc.meeting_id
      ? minutesOpeningWebHref(
          minutesOpening(doc.meeting_id, minutesById.get(doc.meeting_id)),
        )
      : documentWebHref(doc.id);
  const openFile = (doc: ResourceDocumentRow) => {
    router.push(fileHref(doc));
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
          // Minutes by their own address, which names them whatever has
          // loaded and opens on either app.
          copyLink(
            doc.meeting_id ? minutesWebHref(doc.meeting_id) : documentWebHref(doc.id),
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
          router.push(accessPath(doc.id, doc.folder ?? null));
          return;
        case "move":
          setDialog({ kind: "move", files: [doc] });
          return;
        case "new-version":
          versionOf.current = doc;
          versionInput.current?.click();
          return;
        default:
          return;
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
        case "new-folder":
          setDialog({ kind: "new-folder", target: { inside: place } });
          return;
        case "upload-here":
          if (folder) router.push(uploadPath(folder.name));
          return;
        case "access":
          if (folder) router.push(accessPath(folder.id, folder.name));
          return;
        default:
          return;
      }
    });
  };

  /** Move several files at once: a folder's selection. */
  const moveFiles = (
    files: readonly ResourceDocumentRow[],
    onMoved?: () => void,
  ) => setDialog({ kind: "move", files, onMoved });

  /** New folder at the top, or inside the place. */
  const newFolder = (inside: ResourcesPlace | null) =>
    setDialog({ kind: "new-folder", target: { inside } });

  const dialogs = (
    <>
      <input
        ref={versionInput}
        type="file"
        accept={acceptAttribute("document")}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          const doc = versionOf.current;
          event.target.value = "";
          versionOf.current = null;
          if (file && doc) void uploadVersion(doc, file);
        }}
      />
      <MoveResourceDialog
        files={dialog?.kind === "move" ? dialog.files : []}
        data={data}
        onClose={() => setDialog(null)}
        onMoved={dialog?.kind === "move" ? dialog.onMoved : undefined}
      />
      <NewFolderDialog
        target={dialog?.kind === "new-folder" ? dialog.target : null}
        onClose={() => setDialog(null)}
        onMade={(name) => router.push(folderPath(name))}
      />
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

  return {
    fileEntries,
    folderEntries,
    openFile,
    /** Where a file's address goes, once the minutes read has settled. */
    fileHref,
    minutesSettled: minutesMeetings.settled,
    download,
    moveFiles,
    newFolder,
    dialogs,
  };
}
