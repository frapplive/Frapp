import { formatActedLabel } from "@repo/formatting";
import type { components } from "@repo/api-sdk";

type DriveConnection = components["schemas"]["GoogleDriveConnectionDto"];

/**
 * The Drive folder's one state line in Documents, the same words on web and
 * the phone (#5583, Paul's Drive-as-a-folder pick, 2026-11-25): what it
 * holds and when it last matched Drive, and how much a pass left out
 * rather than hiding it ("Synced today at 8:40 PM · 494 files · 753 left
 * out · 209 folders not read").
 */
export function driveFolderLine(
  connection: DriveConnection,
  now: Date = new Date(),
): string {
  if (connection.status === "no_access") {
    return "Frapp can't see it in Google Drive";
  }
  const files = countOf(connection.synced_count, "file");
  if (driveCopying(connection, now)) return `Syncing · ${files} so far`;
  const parts = [
    formatActedLabel("Synced", connection.last_synced_at, now) ??
      "Never synced",
    files,
  ];
  if (connection.skipped_count > 0) {
    parts.push(`${connection.skipped_count.toLocaleString("en-US")} left out`);
  }
  if (connection.folders_left_out > 0) {
    parts.push(`${countOf(connection.folders_left_out, "folder")} not read`);
  }
  return parts.join(" · ");
}

/**
 * Why the line's counts fall short, and what brings the rest in: under the
 * line on web and in the menu on the phone, only when a pass left any out
 * (the Drive panel said this before the line replaced it, 2026-11-25).
 */
export function driveShortfallNote(
  connection: DriveConnection,
  /** The address a folder is shared with so Frapp can open it. */
  email: string | null,
  now: Date = new Date(),
): string | null {
  if (connection.status === "no_access" || driveCopying(connection, now)) {
    return null;
  }
  const notes: string[] = [];
  if (connection.skipped_count > 0) {
    notes.push(
      "Left out: Forms and shortcuts, file types Documents doesn't take, files over 25 MB, and files Frapp can't download.",
    );
  }
  if (connection.folders_left_out > 0) {
    notes.push(
      `Not read: folders Frapp can't open in Drive. Share them with ${email ?? "Frapp"} as an Editor to bring them in.`,
    );
  }
  return notes.length > 0 ? notes.join(" ") : null;
}

/** A synced folder in Google Drive, to open from Documents. */
export function driveFolderUrl(driveFolderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(driveFolderId)}`;
}

/** "1 file", "2,169 files": a count with its noun, as every Resources line says one. */
export function countOf(value: number, noun: string): string {
  return `${value.toLocaleString("en-US")} ${noun}${value === 1 ? "" : "s"}`;
}

/**
 * The Drive symbol in Resources' header (cutover 3C11, #7303; board
 * R4Sync), for whoever manages the connection: up to date, copying, can't
 * reach the folder, or not syncing at all. Its words open on tap or hover, as
 * every status symbol's do.
 */
export type DriveSyncState = "current" | "copying" | "lost" | "stopped";

/** A folder is read every 15 minutes, so a day without a pass is a stop. */
const DRIVE_STOPPED_AFTER_MS = 24 * 60 * 60 * 1000;

type DrivePasses = Pick<
  DriveConnection,
  "syncing" | "last_synced_at" | "connected_at"
>;

/** No pass has finished for a day: since the last one, or since connecting. */
function drivePassesStopped(connection: DrivePasses, now: Date): boolean {
  const last = connection.last_synced_at ?? connection.connected_at;
  return now.getTime() - Date.parse(last) > DRIVE_STOPPED_AFTER_MS;
}

/**
 * Whether files are on their way. The server calls a folder that is due
 * `syncing`, and one nothing comes for stays due, so a day with no pass
 * finished says otherwise.
 */
export function driveCopying(
  connection: DrivePasses,
  now: Date = new Date(),
): boolean {
  return connection.syncing && !drivePassesStopped(connection, now);
}

/**
 * `available` is false where the server has no Google Drive to sync with: the
 * connection is still there, and nothing of it has moved since. A folder no
 * pass has finished for yet is being copied, never up to date.
 */
export function driveSyncState(
  connection: DrivePasses & Pick<DriveConnection, "status">,
  {
    available,
    asked = false,
    now = new Date(),
  }: { available: boolean; asked?: boolean; now?: Date },
): DriveSyncState {
  if (!available) return "stopped";
  if (connection.status === "no_access") return "lost";
  if (drivePassesStopped(connection, now)) return "stopped";
  return connection.syncing || asked || !connection.last_synced_at
    ? "copying"
    : "current";
}

/**
 * The small mark on the Drive symbol's corner, so the states differ by shape
 * as well as colour (#8631, Paul 2026-12-24): a check, a clock, an exclamation
 * mark, two bars, each cut out of a filled circle. In the symbol's own units, 24 across.
 */
export const DRIVE_STATE_MARK = {
  /** The symbol's side, and the mark's drawing: larger, since a phone cuts
   * off what a drawing puts past its own edge. Both start top left. */
  symbolBox: 24,
  box: 27,
  center: { x: 20, y: 18.5 },
  radius: 6,
  /** The clear gap round it. */
  gap: 1.5,
  strokeWidth: 1.7,
  paths: {
    current: "M17.4 18.7l1.8 1.8 3.4-3.7",
    copying: "M20 15.4v3.2l1.9 1.3",
    lost: "M20 15.3v3.4M20 21.4v.1",
    stopped: "M18.4 16.3v4.4M21.6 16.3v4.4",
  } satisfies Record<DriveSyncState, string>,
} as const;

export const DRIVE_STATUS_WORDS = {
  label: "Google Drive",
  states: {
    current: "Drive up to date",
    copying: "Copying from Drive",
    lost: "Drive folder unreachable",
    stopped: "Drive stopped syncing",
  } satisfies Record<DriveSyncState, string>,
  lostLine: (email: string | null) =>
    email
      ? `Share the folder with ${email} again, or connect another.`
      : "Share the folder with Frapp again, or connect another.",
  /** Sync only marks the folder due; the pass runs within a minute (note 214). */
  checkAgain: "Check again now",
  asked: "Asked Google Drive for changes",
  cantAsk: "Couldn't ask Google Drive for changes",
  openFolder: "Open in Google Drive",
  settings: "Drive settings",
  /** Connect on day one (R4Empty), by the folder's link. */
  connectTitle: "Connect Google Drive",
  connectLine: (email: string | null) =>
    email
      ? `Share the folder with ${email} as an Editor, then paste its link.`
      : "Share the folder with Frapp as an Editor, then paste its link.",
  folderLink: "Folder link",
  folderLinkPlaceholder: "https://drive.google.com/drive/folders/…",
  connect: "Connect",
  connected: "Connected. Copying the folder now",
  cantConnect: "Couldn't connect the folder",
  /**
   * Connect by picking (3C13, #7505; #5583 on today's page): Google's own
   * folder picker first, wherever this server has one, and the link one
   * press away.
   */
  pickLine: "Frapp sees only the folder you pick.",
  chooseFolder: "Choose a folder in Google Drive",
  untitledFolder: "Untitled folder",
  pickAgain: "Choose another folder",
  cantPick: "Couldn't open Google's folder picker.",
  useLink: "Paste a folder link instead",
  usePicker: "Choose it in Google Drive instead",
  /** The one step Google leaves to the officer: share it with Frapp. */
  shareTitle: "Share it with Frapp as an Editor",
  shareLine: "Share this folder in Drive and it connects here.",
  waiting: "Waiting for the share",
  checkShare: "Check again",
  copyAddress: "Copy address",
  copyFailed: "Couldn't copy. Select the address and copy it instead.",
  connectedFolder: (name: string) => `${name} connected. Copying it now`,
} as const;
