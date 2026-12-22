import type { ReactNode } from "react";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { sharedDocumentCard } from "@repo/hooks/composer-form-cards";
import {
  RESOURCES_WORDS,
  UPLOAD_WORDS,
  fileMenu,
  folderMenu,
  menuFolderOf,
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
  libraryHasMinutes,
  resourceMenuEntries,
  starredOf,
  useResourceMenuState,
} from "@repo/hooks/use-resource-menu";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentVersion,
} from "@/lib/more/document-upload";
import { asRoute } from "@/lib/href";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { errorToast, toastLine, toast } from "../ui/toast";
import {
  resourceAccessPath,
  resourceFilePath,
  resourceUploadPath,
  resourcesPath,
} from "../shell/places";
import { fileOpening, minutesOpeningRoute } from "./open-file";
import { canDrawPdf } from "./pdf-file";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  NewFolderDialog,
  RESOURCE_TOASTS,
  RenameResourceDialog,
} from "./resource-dialogs";
import { MoveResourceSheet } from "./resource-move";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { useShareOneSheet } from "./share-one-sheet";

/** Each row's symbol (R4Phones2). */
const SYMBOLS: Record<ResourceMenuAction, SymbolName> = {
  open: "open",
  "open-in-drive": "drive",
  download: "share",
  "copy-link": "link",
  "send-in-chat": "message",
  details: "details",
  "new-version": "upload",
  "new-folder": "newFolder",
  "upload-here": "upload",
  rename: "edit",
  "rename-in-drive": "edit",
  move: "folder",
  star: "star",
  unstar: "starred",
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
  return resourceMenuEntries(rows, act, (row, onSelect) => ({
    label: row.label,
    track: `Resource menu: ${row.action}`,
    icon: SYMBOLS[row.action],
    onSelect,
    opens:
      row.action === "open-in-drive" ||
      row.action === "rename-in-drive" ||
      undefined,
    danger: row.destructive,
  }));
}

function copyLink(path: string) {
  copyText(
    `${webAppOrigin()}${path}`,
    RESOURCES_WORDS.linkCopied,
    "Copy file link",
    RESOURCES_WORDS.copyFailed,
  );
}

function openPage(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() =>
    errorToast({ line: RESOURCES_WORDS.cantOpen }),
  );
}

/**
 * Resources' one menu on the phone (3C5, #7297; R4Phones2): web's
 * `resources/resource-menu.tsx`, opened by a long press as a sheet headed
 * by the thing. A tap opens a file, so its sheet has no Open, and Download
 * is Save or share, which hands the file to the share sheet
 * (`fileMenu`'s `platform: "phone"`).
 *
 * A tap opens a PDF or a photo in the phone's viewer (3C8, #7300; web's is
 * 3C7), hands any other file to the share sheet, as today's Documents
 * screen does, and opens minutes on their meeting's screen (3C10, #7302;
 * `minutesOpeningRoute` in `open-file.ts`). Upload
 * here and Who can see push their own screens (3C6, #7298; 3C9, #7301),
 * New folder and Move open a dialog and a sheet, and Upload a new version
 * picks the file and sends it.
 */
export function useResourceMenu(
  data: ResourcesData,
  /** The place this screen stands in: deleting it steps back out. */
  standingKey: string | null,
) {
  const fetchUrl = useDocumentDownloadUrl();
  const requestVersionUrl = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();
  // Which meeting each minutes row files, for where a tap on it goes.
  // Read only where some minutes are in the library.
  const minutesMeetings = useMinutesMeetings({
    enabled: libraryHasMinutes(data),
  });
  const menu = useResourceMenuState({
    minutes: minutesMeetings,
    setPin: useSetDocumentPin(),
    setStar: useSetDocumentStar(),
    openPage,
    copyLink,
    toasts: RESOURCE_TOASTS,
  });
  const minutesOf = menu.minutesOf;
  // The member's own stars, for each menu's Star or Unstar: read only where
  // the library is (the stars route is behind the documents module).
  const stars = useDocumentStars({ enabled: !!data.index }).data;

  // A new version takes the file's place (#6055): picked, gated and sent as
  // today's Documents screen sends one.
  const newVersion = async (doc: ResourceDocumentRow) => {
    const picked = canPickFiles()
      ? await pickDocumentFile()
      : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      errorToast({
        line: toastLine(UPLOAD_WORDS.cantNewVersion, picked.reason),
        track: "resource-menu: toast line",
      });
      return;
    }
    const result = await uploadDocumentVersion(picked.image, {
      requestUploadUrl: ({ filename, content_type, size_bytes }) =>
        requestVersionUrl.mutateAsync({
          id: doc.id,
          filename,
          content_type,
          size_bytes,
        }),
      replace: (body) => replaceFile.mutateAsync({ id: doc.id, ...body }),
    });
    if (result.status === "uploaded") {
      toast({ line: UPLOAD_WORDS.newVersionDone });
    } else {
      errorToast({
        line: toastLine(UPLOAD_WORDS.cantNewVersion, result.reason),
        track: "resource-menu: new version failed",
      });
    }
  };

  // One share sheet at a time, the latest tap winning (`useShareOneSheet`).
  const shareOne = useShareOneSheet(RESOURCES_WORDS.cantDownload);
  const shareFile = (doc: ResourceDocumentRow) =>
    shareOne(doc.id, () => fetchUrl.mutateAsync(doc.id));

  const openFile = (doc: ResourceDocumentRow) => {
    switch (fileOpening(doc, { drawsPdf: canDrawPdf() })) {
      case "minutes":
        if (doc.meeting_id) {
          router.push(asRoute(minutesOpeningRoute(minutesOf(doc.meeting_id))));
        }
        return;
      case "viewer":
        // Opening a file drops a sheet still on its way from an earlier
        // tap, so it never lands over the file now open.
        shareOne.drop();
        router.push(asRoute(resourceFilePath(doc.id)));
        return;
      case "share":
        shareFile(doc);
        return;
    }
  };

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
        starred: starredOf(stars, { kind: "document", id: doc.id }),
      }),
      (action) =>
        menu.fileAction(doc, action, {
          open: openFile,
          download: shareFile,
          newVersion: (file) => void newVersion(file),
          access: (file) => router.push(asRoute(resourceAccessPath(file.id))),
        }),
    );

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
          open: (at) => router.push(asRoute(resourcesPath(at.key))),
          uploadHere: (folder) =>
            router.push(asRoute(resourceUploadPath(folder.name))),
          access: (folder) =>
            router.push(asRoute(resourceAccessPath(folder.id))),
        }),
    );

  const sending = menu.shown.sendInChat;
  const dialogs: ReactNode = (
    <>
      <MoveResourceSheet
        files={menu.shown.move}
        data={data}
        onClose={menu.close}
        onMoved={menu.shown.onMoved}
      />
      <NewFolderDialog target={menu.shown.newFolder} onClose={menu.close} />
      <RenameResourceDialog target={menu.shown.rename} onClose={menu.close} />
      <DeleteResourceDialog
        target={menu.shown.delete}
        onClose={menu.close}
        onDeletedPlace={(place) => {
          // Deleting the folder this screen stands in steps out of it.
          if (place.key !== standingKey) return;
          if (router.canGoBack()) router.back();
          else
            router.replace(asRoute(resourcesPath(place.parent?.key ?? null)));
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
    /** Where minutes open, once the minutes read has settled. */
    minutesRoute: (meetingId: string) =>
      minutesOpeningRoute(minutesOf(meetingId)),
    minutesSettled: minutesMeetings.settled,
    shareFile,
    moveFiles: menu.moveFiles,
    newFolder: menu.newFolder,
    dialogs,
  };
}
