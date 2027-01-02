"use client";

import { useState } from "react";
import {
  useChatOnly,
  DRIVE_STATUS_WORDS,
  driveCopying,
  driveFolderLine,
  driveShortfallNote,
  driveSyncState,
  useGoogleDriveStatus,
  useSyncGoogleDrive,
  useMyPermissions,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { failureLine } from "@repo/hooks/error-copy";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { settingsPagePath } from "@repo/hooks/settings-pages";
import { DriveMark, DriveStateLine } from "@repo/ui/web/drive-mark";
import { drivePanelPath } from "./resource-paths";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { useRouter } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { errorToast, toast } from "@repo/ui/web/toast";

/** Drive's settings in the new Settings (3F8, #7450). */
const DRIVE_SETTINGS_PATH = `${settingsPagePath(featurePage("resources"))}?tab=documents&view=drive`;

/**
 * Where Drive's settings open for this viewer: the Resources page of
 * Settings for one who has it (it takes the chapter's config permissions),
 * else the same view over Resources (`?panel=drive`, 3C13, #7505), which a
 * Documents officer (`chapter_docs:manage`) without them reaches.
 */
function useDriveSettingsHref(): string {
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted) ? granted : [];
  return CHAPTER_CONFIG_PERMISSIONS.every((key) => can(key, permissions))
    ? DRIVE_SETTINGS_PATH
    : drivePanelPath();
}

const CHAPTER_CONFIG_PERMISSIONS = [
  "chapter-config:view",
  "chapter-config:manage",
] as const;

/**
 * The Drive symbol in Resources' header (3C11, #7303; board R4Sync), for
 * whoever manages the chapter's Drive folder once one is connected: its
 * mark and colour say up to date, copying, can't reach the folder, or stopped,
 * and its words open on hover; a press opens the state line, what a pass left out, Check
 * again now and the folder in Drive.
 *
 * Check again now only marks the folder due: the pass runs within a minute,
 * so it says "asked", never "synced" (note 214 on #6453). Nothing here
 * claims an access sync: that is #6598.
 */
export function DriveStatusButton({ enabled }: { enabled: boolean }) {
  const status = useGoogleDriveStatus({ enabled });
  const sync = useSyncGoogleDrive();
  const chatOnly = useChatOnly();
  const [open, setOpen] = useState(false);
  const settingsHref = useDriveSettingsHref();
  const router = useRouter();
  const connection = status.data?.connection ?? null;
  if (!enabled || !status.data || !connection) return null;
  const { available, service_account_email: email } = status.data;
  const state = driveSyncState(connection, {
    available,
    asked: sync.isPending,
  });
  const shortfall = driveShortfallNote(connection, email);

  const ask = () =>
    sync.mutate(undefined, {
      onSuccess: () => toast({ line: DRIVE_STATUS_WORDS.asked }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, DRIVE_STATUS_WORDS.cantAsk, {
            serverWritesForMembers: true,
          }),
        }),
    });

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={DRIVE_STATUS_WORDS.label}
      trigger={
        <IconButton size="small" label={DRIVE_STATUS_WORDS.states[state]}>
          <DriveMark state={state} />
        </IconButton>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        <div className="fr:flex fr:flex-col fr:gap-1">
          <DriveStateLine state={state} />
          <p className="fr:m-0 fr:text-label">{connection.folder_name}</p>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {state === "lost"
              ? DRIVE_STATUS_WORDS.lostLine(email)
              : driveFolderLine(connection)}
          </p>
          {shortfall ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {shortfall}
            </p>
          ) : null}
        </div>
        <div className="fr:flex fr:flex-wrap fr:gap-2">
          {state !== "lost" && available && !chatOnly ? (
            <Button
              label={DRIVE_STATUS_WORDS.checkAgain}
              size="small"
              variant="main"
              pending={sync.isPending || driveCopying(connection)}
              onClick={ask}
            />
          ) : null}
          <ButtonLink
            label={DRIVE_STATUS_WORDS.openFolder}
            symbol="opens"
            size="small"
            href={connection.folder_url}
            target="_blank"
            rel="noopener noreferrer"
          />
          {/* Drive's own settings: Settings › Chapter › Resources (3F8). */}
          <Button
            label={DRIVE_STATUS_WORDS.settings}
            size="small"
            onClick={() => {
              setOpen(false);
              router.push(settingsHref);
            }}
          />
        </div>
      </div>
    </Popover>
  );
}
