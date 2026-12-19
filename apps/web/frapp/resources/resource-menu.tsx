"use client";

import { useRouter } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { sharedDocumentCard } from "@repo/hooks/composer-form-cards";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  RESOURCES_WORDS,
  UPLOAD_WORDS,
  fileMenu,
  folderMenu,
  menuFolderOf,
  minutesOpeningWebHref,
  resourcePlaceOf,
  selectDownloadUrl,
  selectForcedDownloadUrl,
  useDocumentDownloadUrl,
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
import { acceptAttribute, documentWebHref } from "@repo/validation";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import type { MenuEntry } from "../ui/menu";
import { toastLine } from "../root/toast-bridge";
import { copyText } from "../ui/copy";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  NewFolderDialog,
  RESOURCE_TOASTS,
  RenameResourceDialog,
} from "./resource-dialogs";
import { MoveResourceDialog } from "./resource-move";
import { accessPath, folderPath, uploadPath } from "./resource-paths";

/** Each row's symbol (R4Menus). */
const ICONS: Record<ResourceMenuAction, ReactNode> = {
  open: <S.expandPane />,
  "open-in-drive": <S.drive />,
  download: <S.download />,
  "copy-link": <S.link />,
  "send-in-chat": <S.message />,
  details: <S.details />,
  "new-version": <S.upload />,
  "new-folder": <S.newFolder />,
  "upload-here": <S.upload />,
  rename: <S.edit />,
  "rename-in-drive": <S.edit />,
  move: <S.moveToFolder />,
  star: <S.star />,
  unstar: <S.unstar />,
  pin: <S.pin />,
  unpin: <S.unpin />,
  access: <S.people />,
  delete: <S.delete />,
};

/** The shared rows as the kit's entries, a line between groups. */
export function menuEntries(
  rows: readonly ResourceMenuRow[],
  act: (action: ResourceMenuAction) => void,
): MenuEntry[] {
  return resourceMenuEntries(rows, act, (row, onSelect) => ({
    label: row.label,
    track: `Resource menu: ${row.action}`,
    icon: ICONS[row.action],
    onSelect,
    trailing:
      row.action === "open-in-drive" || row.action === "rename-in-drive" ? (
        <S.opens aria-hidden />
      ) : undefined,
    danger: row.destructive,
  }));
}

/** Copies an address in Frapp, whole, and says so. */
function copyLink(path: string) {
  copyText(
    `${window.location.origin}${path}`,
    RESOURCES_WORDS.linkCopied,
    "Copy file link",
    RESOURCES_WORDS.copyFailed,
  );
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
  const fetchUrl = useDocumentDownloadUrl();
  const requestVersionUrl = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();
  // Which meeting each minutes row files, for where a press on it goes:
  // read only where some minutes are in the library.
  const minutesMeetings = useMinutesMeetings({
    enabled: libraryHasMinutes(data),
  });
  const menu = useResourceMenuState({
    minutes: minutesMeetings,
    setPin: useSetDocumentPin(),
    setStar: useSetDocumentStar(),
    openPage: openTab,
    copyLink,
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
      toast({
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
      ? minutesOpeningWebHref(menu.minutesOf(doc.meeting_id))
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
        toast({
          line: toastLine(RESOURCES_WORDS.cantDownload, errorCopy(error)),
        }),
    );
  };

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
      starred: starredOf(stars, { kind: "document", id: doc.id }),
    }).filter((row) => !(options?.opened && row.action === "open"));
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

  const folderEntries = (place: ResourcesPlace): MenuEntry[] =>
    menuEntries(
      folderMenu(place.folder, {
        starred: starredOf(
          stars,
          place.folder ? { kind: "folder", id: place.folder.id } : null,
        ),
      }),
      (action) =>
        menu.folderAction(place, action, {
          open: (at) => router.push(folderPath(at.folder?.name ?? at.key)),
          uploadHere: (folder) => router.push(uploadPath(folder.name)),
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
      <ResourceDetails
        doc={menu.shown.details}
        index={data.index}
        audience={data.audience}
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
    moveFiles: menu.moveFiles,
    newFolder: menu.newFolder,
    dialogs,
  };
}
