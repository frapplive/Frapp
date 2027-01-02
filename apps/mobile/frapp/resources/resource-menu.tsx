import type { ReactNode } from "react";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { sharedDocumentCard } from "@repo/hooks/composer-form-cards";
import {
  RESOURCES_WORDS,
  RESOURCE_MENU_SYMBOLS,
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
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentVersion,
} from "@/lib/more/document-upload";
import { asRoute } from "@/lib/href";
import type { MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { toastLine } from "@repo/validation";
import { errorToast, toast } from "@repo/ui/phone/toast";
import {
  resourceAccessPath,
  resourceFilePath,
  resourceUploadPath,
  resourcesPath,
} from "../shell/places";
import { copyPageLink } from "./file-links";
import { fileOpening, minutesOpeningRoute } from "./open-file";
import { canDrawPdf } from "./pdf-file";
import { ResourceDetails } from "./resource-details";
import {
  DeleteResourceDialog,
  LinkGoogleDialog,
  NewFolderDialog,
  RESOURCE_TOASTS,
  RenameResourceDialog,
} from "./resource-dialogs";
import { MoveResourceSheet } from "./resource-move";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { useShareOneSheet } from "./share-one-sheet";

/**
 * Each row's symbol, web's but for two that do something else here: a file
 * opens over the screen, and Download hands it to the share sheet.
 */
const SYMBOLS: Record<ResourceMenuAction, SymbolName> = {
  ...RESOURCE_MENU_SYMBOLS,
  open: "open",
  download: "share",
};

/** The shared rows as the kit's entries, a line between groups. */
function menuEntries(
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

function openPage(url: string) {
  void WebBrowser.openBrowserAsync(url).catch(() =>
    errorToast({ line: RESOURCES_WORDS.cantOpen }),
  );
}

/**
 * Resources' one menu on the phone (3C5, #7297; R4Phones2): web's
 * `resources/resource-menu.tsx`, opened by a long press, beside the
 * thing. A tap opens a file, so its menu has no Open, and Download
 * is Save or share, which hands the file to the share sheet
 * (`fileMenu`'s `platform: "phone"`).
 *
 * A tap opens a PDF or a photo in the phone's viewer (3C8, #7300; web's is
 * 3C7), hands any other file to the share sheet, as today's Documents
 * screen does, and opens minutes on their meeting's screen (3C10, #7302;
 * `minutesOpeningRoute` in `open-file.ts`). Upload
 * here and Permissions push their own screens (3C6, #7298; 3C9, #7301),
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
    linkGoogle: data.linkGoogle,
    minutes: minutesMeetings,
    setPin: useSetDocumentPin(),
    setStar: useSetDocumentStar(),
    openPage,
    copyLink: copyPageLink,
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
  const shareOne = useShareOneSheet(RESOURCES_WORDS.cantDownload, "documents");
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
        router.push(asRoute(resourceFilePath(doc.id, "documents")));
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

  /** Upload into a folder. */
  const uploadTo = (folder: string | null) =>
    router.push(asRoute(resourceUploadPath(folder)));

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
          open: (at) => router.push(asRoute(resourcesPath(at.key))),
          uploadHere: (folder) => uploadTo(folder.name),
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
    /** Where minutes open, once the minutes read has settled. */
    minutesRoute: (meetingId: string) =>
      minutesOpeningRoute(minutesOf(meetingId)),
    minutesSettled: minutesMeetings.settled,
    shareFile,
    /** Opens a Drive file over this screen. */
    openInDrive: menu.openInDrive,
    moveFiles: menu.moveFiles,
    newFolder: menu.newFolder,
    uploadTo,
    dialogs,
  };
}
