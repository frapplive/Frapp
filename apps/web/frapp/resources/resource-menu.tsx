"use client";

import { useRef } from "react";
import { sharedDocumentCard } from "@repo/hooks/composer-form-cards";
import { failureLine } from "@repo/hooks/error-copy";
import {
  RESOURCE_MENU_SYMBOLS,
  UPLOAD_WORDS,
  fileMenu,
  folderMenu,
  menuFolderOf,
  minutesOpeningWebHref,
  resourcePlaceOf,
  useDocumentStars,
  useMinutesMeetings,
  useReplaceDocumentFile,
  useRequestDocumentVersionUploadUrl,
  useSetDocumentPin,
  useSetDocumentStar,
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
  libraryHasMinutes,
  resourceMenuEntries,
  starredOf,
  useResourceMenuState,
} from "@repo/hooks/use-resource-menu";
import { acceptAttribute, documentWebHref, toastLine } from "@repo/validation";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import type { MenuEntry } from "@repo/ui/web/menu";
import { errorToast, toast } from "@repo/ui/web/toast";
import { copyPageLink, useDownloadFile } from "./file-jobs";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  LinkGoogleDialog,
  NewFolderDialog,
  RESOURCE_TOASTS,
  RenameResourceDialog,
} from "./resource-dialogs";
import { MoveResourceDialog } from "./resource-move";
import { accessPath, folderPath, uploadPath } from "./resource-paths";
import { useRouter } from "@repo/ui/web/page-move";

/** The shared rows as the kit's entries, a line between groups. */
function menuEntries(
  rows: readonly ResourceMenuRow[],
  act: (action: ResourceMenuAction) => void,
): MenuEntry[] {
  return resourceMenuEntries(rows, act, (row, onSelect): MenuEntry => ({
    label: row.label,
    track: `Resource menu: ${row.action}`,
    icon: RESOURCE_MENU_SYMBOLS[row.action],
    onSelect,
    opens: row.action === "open-in-drive" || row.action === "rename-in-drive",
    danger: row.destructive,
  }));
}

/** Opens a page in a new tab, out of Frapp's reach. */
function openTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Resources' one menu on web (3C5, #7297; R4Menus): the rows `fileMenu` and
 * `folderMenu` list, nothing added and nothing greyed, each doing its job.
 * Right click and a row's "..." open the same entries.
 *
 * Each row is built here: Upload here opens the upload over the folder
 * and Permissions over the place (`uploadPath`, `accessPath`), New folder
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
  const requestVersionUrl = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();
  // Which meeting each minutes row files, for where a press on it goes:
  // read only where some minutes are in the library.
  const minutesMeetings = useMinutesMeetings({
    enabled: libraryHasMinutes(data),
  });
  const menu = useResourceMenuState({
    linkGoogle: data.linkGoogle,
    minutes: minutesMeetings,
    setPin: useSetDocumentPin(),
    setStar: useSetDocumentStar(),
    openPage: openTab,
    copyLink: copyPageLink,
    toasts: RESOURCE_TOASTS,
  });
  // The member's own stars, for each menu's Star or Unstar: read only where
  // the library is (the stars route is behind the documents module).
  const stars = useDocumentStars({ enabled: !!data.index }).data;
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
      errorToast({
        line: toastLine(UPLOAD_WORDS.cantNewVersion, inspected.description),
        track: "resource-menu: toast line",
      });
      return;
    }
    versioning.current = true;
    try {
      const storagePath = await putDocumentFile(
        file,
        inspected.contentType,
        () =>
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
      errorToast({
        line: failureLine(error, UPLOAD_WORDS.cantNewVersion, {
          serverWritesForMembers: true,
        }),
      });
    } finally {
      versioning.current = false;
    }
  };

  // A file opens in the viewer at its own address (3C7, `resource-file.tsx`):
  // it reads the file through its inline link and never loads that link as
  // a page (`chapter-docs.md` § Two links), which a bare new tab would.
  const fileHref = (doc: ResourceDocumentRow) =>
    doc.meeting_id
      ? minutesOpeningWebHref(menu.minutesOf(doc.meeting_id))
      : documentWebHref(doc.id);
  const openFile = (doc: ResourceDocumentRow) => {
    router.push(fileHref(doc));
  };

  const downloadFile = useDownloadFile();
  const download = (doc: ResourceDocumentRow) => downloadFile(doc.id);

  const fileEntries = (
    index: ResourcesIndex,
    doc: ResourceDocumentRow,
    /**
     * The file is open already: its menu leaves out Open (R4File) and
     * Details, which its name opens.
     */
    options?: { opened?: boolean },
  ): MenuEntry[] => {
    const rows = fileMenu(doc, {
      folder: menuFolderOf(index, doc),
      folders: data.folderRows,
      viewer: data.viewer,
      starred: starredOf(stars, { kind: "document", id: doc.id }),
    }).filter(
      (row) =>
        !options?.opened || (row.action !== "open" && row.action !== "details"),
    );
    return menuEntries(rows, (action) =>
      menu.fileAction(doc, action, {
        open: openFile,
        download,
        access: (file) => router.push(accessPath(file.id, file.folder ?? null)),
        newVersion: (file) => {
          versionOf.current = file;
          versionInput.current?.click();
        },
      }),
    );
  };

  /** Upload into a folder. */
  const uploadTo = (folder: string | null) => router.push(uploadPath(folder));

  const folderEntries = (place: ResourcesPlace): MenuEntry[] =>
    menuEntries(
      folderMenu(place.folder, {
        readOnly: data.viewer.readOnly,
        still: data.viewer.still,
        starred: starredOf(
          stars,
          place.folder ? { kind: "folder", id: place.folder.id } : null,
        ),
      }),
      (action) =>
        menu.folderAction(place, action, {
          open: (at) => router.push(folderPath(at.folder?.name ?? at.key)),
          uploadHere: (folder) => uploadTo(folder.name),
          access: (folder) => router.push(accessPath(folder.id, folder.name)),
        }),
    );

  const sending = menu.shown.sendInChat;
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
        files={menu.shown.move}
        data={data}
        onClose={menu.close}
        onMoved={menu.shown.onMoved}
      />
      <NewFolderDialog
        target={menu.shown.newFolder}
        onClose={menu.close}
        onMade={(folder, openAccess) =>
          router.push(
            openAccess
              ? accessPath(folder.id, folder.name)
              : folderPath(folder.name),
          )
        }
      />
      <RenameResourceDialog target={menu.shown.rename} onClose={menu.close} />
      <DeleteResourceDialog
        target={menu.shown.delete}
        onClose={menu.close}
        onDeletedFile={(doc) => {
          if (doc.id !== openFileId) return;
          const place = data.index ? resourcePlaceOf(data.index, doc) : null;
          router.replace(folderPath(place?.folder?.name ?? place?.key ?? null));
        }}
        onDeletedPlace={(place) => {
          // Deleting the folder the page stands in steps out of it.
          if (place.key === standingKey) {
            const parent = place.parent;
            router.replace(
              folderPath(parent?.folder?.name ?? parent?.key ?? null),
            );
          }
        }}
      />
      {sending ? (
        <SendInChatPicker
          card={() =>
            sharedDocumentCard({
              id: sending.id,
              name: sending.title,
              folder: sending.folder,
            })
          }
          onClose={menu.close}
        />
      ) : null}
      <LinkGoogleDialog open={menu.shown.linkGoogle} onClose={menu.close} />
      <ResourceDetails
        doc={menu.shown.details}
        index={data.index}
        onClose={menu.close}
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
    asksForGoogle: menu.asksForGoogle,
    openInDrive: menu.openInDrive,
    moveFiles: menu.moveFiles,
    newFolder: menu.newFolder,
    uploadTo,
    dialogs,
  };
}
