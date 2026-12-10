"use client";

import { can } from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { errorCopy } from "./error-copy";
import { DRIVE_STATUS_WORDS, driveFolderLine } from "./google-drive-line";
import {
  useDisconnectGoogleDrive,
  useGoogleDriveStatus,
} from "./use-google-drive";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Resources › Documents › Google Drive (3F8, #7450;
 * R12Map's "Google Drive" chip on Resources): the chapter's Drive folder,
 * its state, Connect while none is, and Disconnect, which asks first. The
 * routes need `chapter_docs:manage` and Documents on.
 *
 * Who sees what a folder brings in (#5220) and Google's own picker stay on
 * today's Documents panel until the new look draws them. Web's view and the
 * phone's screen both draw this model.
 */
export const DRIVE_SETTINGS_WORDS = {
  title: DRIVE_STATUS_WORDS.label,
  notConnected: "Not connected",
  connect: DRIVE_STATUS_WORDS.connectTitle,
  openFolder: DRIVE_STATUS_WORDS.openFolder,
  /** Who sees what it brings in: today's Documents panel. */
  access: "Who sees its files",
  accessLine: "Set on today's Documents page until it's rebuilt.",
  disconnect: "Disconnect",
  disconnectTitle: (folder: string) => `Disconnect ${folder}?`,
  disconnectLine:
    "Its files leave Documents within a minute. Nothing in Google Drive changes, and you can connect it again later.",
  disconnected: "Google Drive disconnected",
  disconnectFailed: "Couldn't disconnect",
  unavailable: "Google Drive isn't set up on this server.",
  failed: "Couldn't load Google Drive.",
  line: "Files in the connected folder show in Documents and stay up to date.",
  offline: CHAPTER_CHANNELS_WORDS.offline,
} as const;

/** Who may connect and disconnect: the Drive routes' permission. */
export function canManageDrive(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("chapter_docs:manage", permissions ?? []);
}

export function useDriveSettings({
  enabled = true,
  tell,
}: {
  enabled?: boolean;
  tell: (line: string) => void;
}) {
  const granted = useMyPermissions().data?.permissions;
  const manages = canManageDrive(granted as string[] | undefined);
  const status = useGoogleDriveStatus({ enabled: enabled && manages });
  const disconnect = useDisconnectGoogleDrive();
  const connection = status.data?.connection ?? null;
  return {
    manages,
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
        tell(`${DRIVE_SETTINGS_WORDS.disconnectFailed}. ${errorCopy(error)}`);
        return false;
      }
    },
  };
}
