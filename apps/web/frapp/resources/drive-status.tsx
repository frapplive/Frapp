"use client";

import { ArrowUpRight, Triangle } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DRIVE_STATUS_WORDS,
  RESOURCES_WORDS,
  driveFolderLine,
  driveShortfallNote,
  driveSyncState,
  useConnectGoogleDrive,
  useGoogleDriveStatus,
  useSyncGoogleDrive,
  type DriveSyncState,
  useMyPermissions,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { errorCopy } from "@repo/hooks/error-copy";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { settingsPagePath } from "@repo/hooks/settings-pages";
import { toastLine } from "../root/toast-bridge";
import { todaysPage } from "./resource-paths";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Popover } from "../ui/popover";
import { toast } from "../ui/toast";

/** Drive's settings in the new Settings (3F8, #7450). */
const DRIVE_SETTINGS_PATH = `${settingsPagePath(featurePage("resources"))}?tab=documents&view=drive`;

/**
 * Where Drive's settings open for this viewer: the Resources page of
 * Settings for one who has it (it takes the chapter's config permissions),
 * else today's Documents panel, which a Documents officer
 * (`chapter_docs:manage`) without them still reaches Disconnect from.
 */
function useDriveSettingsHref(): string {
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted) ? granted : [];
  return CHAPTER_CONFIG_PERMISSIONS.every((key) => can(key, permissions))
    ? DRIVE_SETTINGS_PATH
    : todaysPage("/documents");
}

const CHAPTER_CONFIG_PERMISSIONS = [
  "chapter-config:view",
  "chapter-config:manage",
] as const;

const STATE_TONE_CLASSES: Record<DriveSyncState, string> = {
  current: "fr:text-ok",
  copying: "fr:text-warn",
  lost: "fr:text-bad",
};

/**
 * The Drive symbol in Resources' header (3C11, #7303; board R4Sync), for
 * whoever manages the chapter's Drive folder once one is connected: its
 * colour says up to date, copying, or can't reach the folder, and its words
 * open on hover; a press opens the state line, what a pass left out, Check
 * again now and the folder in Drive.
 *
 * Check again now only marks the folder due: the pass runs within a minute,
 * so it says "asked", never "synced" (note 214 on #6453). Nothing here
 * claims an access sync: that is #6598.
 */
export function DriveStatusButton({ enabled }: { enabled: boolean }) {
  const status = useGoogleDriveStatus({ enabled });
  const sync = useSyncGoogleDrive();
  const [open, setOpen] = useState(false);
  const settingsHref = useDriveSettingsHref();
  const connection = status.data?.connection ?? null;
  if (!enabled || !status.data?.available || !connection) return null;
  const state = driveSyncState(connection, sync.isPending);
  const shortfall = driveShortfallNote(connection);

  const ask = () =>
    sync.mutate(undefined, {
      onSuccess: () => toast({ line: DRIVE_STATUS_WORDS.asked }),
      onError: (error) =>
        toast({
          line: toastLine(
            DRIVE_STATUS_WORDS.cantAsk,
            errorCopy(error, undefined, { serverWritesForMembers: true }),
          ),
        }),
    });

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={DRIVE_STATUS_WORDS.label}
      trigger={
        <IconButton
          size="small"
          label={DRIVE_STATUS_WORDS.states[state]}
          data-state={state}
          className={STATE_TONE_CLASSES[state]}
        >
          <Triangle aria-hidden="true" />
        </IconButton>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3">
        <div className="fr:flex fr:flex-col fr:gap-1">
          <p
            className={cn(
              "fr:m-0 fr:text-label fr:font-semibold",
              STATE_TONE_CLASSES[state],
            )}
          >
            {DRIVE_STATUS_WORDS.states[state]}
          </p>
          <p className="fr:m-0 fr:text-label">{connection.folder_name}</p>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {state === "lost"
              ? DRIVE_STATUS_WORDS.lostLine(status.data.service_account_email)
              : driveFolderLine(connection)}
          </p>
          {shortfall ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {shortfall}
            </p>
          ) : null}
        </div>
        <div className="fr:flex fr:flex-wrap fr:gap-2">
          {state !== "lost" ? (
            <Button
              size="small"
              variant="main"
              pending={sync.isPending || connection.syncing}
              onClick={ask}
            >
              {DRIVE_STATUS_WORDS.checkAgain}
            </Button>
          ) : null}
          <Button size="small" asChild>
            <a
              href={connection.folder_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {DRIVE_STATUS_WORDS.openFolder}
              <ArrowUpRight aria-hidden="true" />
            </a>
          </Button>
          {/* Drive's own settings: Settings › Chapter › Resources (3F8). */}
          <Button size="small" asChild>
            <a href={settingsHref}>{DRIVE_STATUS_WORDS.settings}</a>
          </Button>
        </div>
      </div>
    </Popover>
  );
}

/**
 * Connect on day one (R4Empty): the chapter's Drive folder by its link,
 * once it is shared with Frapp. Google's own folder picker, which today's
 * Drive panel opens first, is still to come in the new look.
 */
export function ConnectDriveDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={DRIVE_STATUS_WORDS.connectTitle}
    >
      {open ? <ConnectForm onClose={onClose} /> : null}
    </Dialog>
  );
}

function ConnectForm({ onClose }: { onClose: () => void }) {
  const status = useGoogleDriveStatus();
  const connect = useConnectGoogleDrive();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const trimmed = link.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || connect.isPending) return;
    connect.mutate(
      { folderLink: trimmed, whoCanSee: null },
      {
        onSuccess: () => {
          toast({ line: DRIVE_STATUS_WORDS.connected });
          onClose();
        },
        onError: (failure) =>
          setError(
            errorCopy(failure, undefined, { serverWritesForMembers: true }),
          ),
      },
    );
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {DRIVE_STATUS_WORDS.connectLine(
          status.data?.service_account_email ?? null,
        )}
      </p>
      <Field label={DRIVE_STATUS_WORDS.folderLink} error={error}>
        <TextField
          size="base"
          autoFocus
          value={link}
          placeholder={DRIVE_STATUS_WORDS.folderLinkPlaceholder}
          onChange={(event) => {
            setLink(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          type="submit"
          pending={connect.isPending}
          unmet={trimmed ? null : DRIVE_STATUS_WORDS.folderLink}
        >
          {DRIVE_STATUS_WORDS.connect}
        </Button>
      </div>
    </form>
  );
}
