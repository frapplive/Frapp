import { useRef, useState, type ReactNode } from "react";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  RESOURCES_WORDS,
  RESOURCE_MENU_GROUP,
  UPLOAD_WORDS,
  driveFolderUrl,
  fileMenu,
  folderMenu,
  menuFolderOf,
  useDocumentDownloadUrl,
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
import { errorCopy } from "@repo/hooks/error-copy";
import {
  documentWebHref,
  documentsFolderWebHref,
  minutesWebHref,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { shareDocumentFile } from "@/lib/more/document-file";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentVersion,
} from "@/lib/more/document-upload";
import { asRoute } from "@/lib/href";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";
import {
  resourceAccessPath,
  resourceFilePath,
  resourceUploadPath,
  resourcesPath,
} from "../shell/places";
import { fileOpening } from "./open-file";
import { canDrawPdf } from "./pdf-file";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  NewFolderDialog,
  RenameResourceDialog,
  type NewFolderTarget,
  type ResourceTarget,
} from "./resource-dialogs";
import { MoveResourceSheet } from "./resource-move";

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
  | { kind: "move"; files: readonly ResourceDocumentRow[]; onMoved?: () => void }
  | { kind: "new-folder"; target: NewFolderTarget }
  | null;

/**
 * Resources' one menu on the phone (3C5, #7297; R4Phones2): web's
 * `resources/resource-menu.tsx`, opened by a long press as a sheet headed
 * by the thing. A tap opens a file, so its sheet has no Open, and Download
 * is Save or share, which hands the file to the share sheet
 * (`fileMenu`'s `platform: "phone"`).
 *
 * A tap opens a PDF or a photo in the phone's viewer (3C8, #7300; web's is
 * 3C7), hands any other file to the share sheet, as today's Documents
 * screen does, and opens minutes on their meeting's screen until 3B builds
 * its own (`open-file.ts`). Upload
 * here and Who can see push their own screens (3C6, #7298; 3C9, #7301),
 * New folder and Move open a dialog and a sheet, and Upload a new version
 * picks the file and sends it.
 */
export function useResourceMenu(
  data: ResourcesData,
  /** The place this screen stands in: deleting it steps back out. */
  standingKey: string | null,
) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const fetchUrl = useDocumentDownloadUrl();
  const setPin = useSetDocumentPin();
  const requestVersionUrl = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();

  // A new version takes the file's place (#6055): picked, gated and sent as
  // today's Documents screen sends one.
  const newVersion = async (doc: ResourceDocumentRow) => {
    const picked = canPickFiles() ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      toast({ line: toastLine(UPLOAD_WORDS.cantNewVersion, picked.reason) });
      return;
    }
    const result = await uploadDocumentVersion(picked.image, {
      requestUploadUrl: ({ filename, content_type, size_bytes }) =>
        requestVersionUrl.mutateAsync({ id: doc.id, filename, content_type, size_bytes }),
      replace: (body) => replaceFile.mutateAsync({ id: doc.id, ...body }),
    });
    toast({
      line:
        result.status === "uploaded"
          ? UPLOAD_WORDS.newVersionDone
          : toastLine(UPLOAD_WORDS.cantNewVersion, result.reason),
    });
  };

  // One share sheet at a time, and the latest tap wins: iOS refuses a
  // second sheet over the first, as today's Documents screen guards.
  const sharing = useRef<string | null>(null);

  // A file is handed to the share sheet, saved or opened in an app the
  // member picks, never shown as a page (`chapter-docs.md` § Two links,
  // #4409): the same for a tap and for Save or share.
  const shareFile = (doc: ResourceDocumentRow) => {
    sharing.current = doc.id;
    fetchUrl
      .mutateAsync(doc.id)
      .then((read) =>
        shareDocumentFile(doc.id, read, () => sharing.current === doc.id),
      )
      .then(
        (shared) => {
          if (!shared && sharing.current === doc.id) {
            toast({ line: RESOURCES_WORDS.cantDownload });
          }
        },
        (error: unknown) =>
          toast({
            line: toastLine(RESOURCES_WORDS.cantDownload, errorCopy(error)),
          }),
      )
      .finally(() => {
        if (sharing.current === doc.id) sharing.current = null;
      });
  };

  const openFile = (doc: ResourceDocumentRow) => {
    switch (fileOpening(doc, { drawsPdf: canDrawPdf() })) {
      case "minutes":
        if (doc.meeting_id) openMinutes(doc.meeting_id);
        return;
      case "viewer":
        // Opening a file drops a sheet still on its way from an earlier
        // tap, so it never lands over the file now open.
        sharing.current = null;
        router.push(asRoute(resourceFilePath(doc.id)));
        return;
      case "share":
        shareFile(doc);
        return;
    }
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
            shareFile(doc);
            return;
          case "copy-link":
            copyLink(
              doc.meeting_id
                ? minutesWebHref(doc.meeting_id)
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
          case "move":
            setDialog({ kind: "move", files: [doc] });
            return;
          case "new-version":
            void newVersion(doc);
            return;
          case "access":
            router.push(asRoute(resourceAccessPath(doc.id)));
            return;
          default:
            return;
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
            openPage(driveFolderUrl(folder.drive_folder_id));
          }
          return;
        case "copy-link":
          // By its full name, which today's page opens too: most of the
          // chapter is still on it. The new page reads either.
          copyLink(documentsFolderWebHref(folder?.name ?? place.key));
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
          if (folder) router.push(asRoute(resourceUploadPath(folder.name)));
          return;
        case "access":
          if (folder) router.push(asRoute(resourceAccessPath(folder.id)));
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

  const dialogs: ReactNode = (
    <>
      <MoveResourceSheet
        files={dialog?.kind === "move" ? dialog.files : []}
        data={data}
        onClose={() => setDialog(null)}
        onMoved={dialog?.kind === "move" ? dialog.onMoved : undefined}
      />
      <NewFolderDialog
        target={dialog?.kind === "new-folder" ? dialog.target : null}
        onClose={() => setDialog(null)}
      />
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

  return {
    fileEntries,
    folderEntries,
    openFile,
    shareFile,
    moveFiles,
    newFolder,
    dialogs,
  };
}
