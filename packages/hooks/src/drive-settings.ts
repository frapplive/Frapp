"use client";

import { can } from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import { DRIVE_STATUS_WORDS, driveFolderLine } from "./google-drive-line";
import {
  useDisconnectGoogleDrive,
  useGoogleDriveStatus,
} from "./use-google-drive";
import { useDocumentFolders } from "./use-documents";
import { useMyPermissions } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Chapter › Resources › Documents › Google Drive (3F8, #7450;
 * R12Map's "Google Drive" chip on Resources): the chapter's Drive folder,
 * its state, Connect while none is, and Disconnect, which asks first. The
 * routes need `chapter_docs:manage` and Documents on.
 *
 * Who sees what the folder brings in is the connected folder's own Who can
 * see and edit (3C9's screen, opened on the folder sync made for it: #5220,
 * #7505). Web's view and the phone's screen both draw this model; web's
 * Connect opens Google's own picker first (3C13, #7505).
 */
export const DRIVE_SETTINGS_WORDS = {
  title: DRIVE_STATUS_WORDS.label,
  notConnected: "Not connected",
  connect: DRIVE_STATUS_WORDS.connectTitle,
  openFolder: DRIVE_STATUS_WORDS.openFolder,
  /** Who sees what it brings in: the connected folder's Who can see and edit. */
  access: "Who sees its files",
  accessLine: "Its subfolders start the same way.",
  disconnect: "Disconnect",
  disconnectTitle: (folder: string) => `Disconnect ${folder}?`,
  disconnectLine:
    "Its files leave Documents within a minute. Nothing in Google Drive changes, and you can connect it again later.",
  disconnected: "Google Drive disconnected",
  disconnectFailed: "Couldn't disconnect",
  unavailable: "Google Drive isn't set up on this server.",
  failed: "Couldn't load Google Drive.",
  offline: CHAPTER_CHANNELS_WORDS.offline,
} as const;

/**
 * The folder sync made for the connected Drive folder, when the viewer may
 * set who sees it (Can manage): what "Who sees its files" opens. Null
 * before the first pass has made it, or for a viewer who can't manage it.
 */
export function driveRootFolder<
  Folder extends {
    drive_folder_id?: string | null;
    my_level?: string | null;
  },
>(
  folders: readonly Folder[] | null | undefined,
  connection: { folder_id: string } | null | undefined,
): Folder | null {
  if (!connection || !Array.isArray(folders)) return null;
  const root = folders.find(
    (folder) => folder.drive_folder_id === connection.folder_id,
  );
  return root && root.my_level === "manage" ? root : null;
}

/** Who may connect and disconnect: the Drive routes' permission. */
export function canManageDrive(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("chapter_docs:manage", permissions ?? []);
}

export function useDriveSettings({
  enabled = true,
  withRootFolder = false,
  tell,
}: {
  enabled?: boolean;
  /**
   * Read the chapter's folders for `rootFolder` (Who sees its files): the
   * Drive view's, not the Settings row's, which shows only the name.
   */
  withRootFolder?: boolean;
  tell: Tell;
}) {
  const granted = useMyPermissions().data?.permissions;
  const manages = canManageDrive(granted as string[] | undefined);
  const chatOnly = useChatOnly();
  const status = useGoogleDriveStatus({ enabled: enabled && manages });
  const disconnect = useDisconnectGoogleDrive();
  const connection = status.data?.connection ?? null;
  const folders = useDocumentFolders({
    enabled: enabled && withRootFolder && manages && !!connection,
  });
  return {
    manages,
    /** Connect: not while the chapter is chat only, which can disconnect. */
    canConnect: manages && !chatOnly,
    /** The connected folder's row in Documents, for Who sees its files. */
    rootFolder: driveRootFolder(folders.data, connection),
    status,
    available: status.data?.available ?? false,
    connection,
    /** The row's value: the folder's name, or that none is connected. */
    value: status.data
      ? (connection?.folder_name ?? DRIVE_SETTINGS_WORDS.notConnected)
      : null,
    /** Under the folder's name: when it last synced, or why it can't. */
    stateLine: connection ? driveFolderLine(connection) : null,
    disconnecting: disconnect.isPending,
    disconnect: async (): Promise<boolean> => {
      try {
        await disconnect.mutateAsync();
        tell(DRIVE_SETTINGS_WORDS.disconnected);
        return true;
      } catch (error) {
        tell(
          failureLine(error, DRIVE_SETTINGS_WORDS.disconnectFailed),
          "failed",
        );
        return false;
      }
    },
  };
}
