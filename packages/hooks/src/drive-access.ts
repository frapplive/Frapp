import { formatActedLabel } from "@repo/formatting";
import type { components } from "@repo/api-sdk";
import { matchesWordStarts } from "./fuzzy-match";
import { countOf } from "./google-drive-line";
import { whoCanSummary } from "./module-settings";

/**
 * Who can open a chapter's Google Drive folders, once it follows Frapp (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive): what Settings says
 * about it, and the list an officer reads before turning it on. Pure; the reads
 * and the writes are `use-drive-access.ts`.
 */
export type DriveAccess = components["schemas"]["GoogleDriveAccessDto"];
export type DriveAccessReview =
  components["schemas"]["GoogleDriveAccessReviewDto"];
type DriveAccessProblem = NonNullable<DriveAccess["problem"]>;
type Folder = components["schemas"]["GoogleDriveAccessFolderDto"];

export const DRIVE_ACCESS_WORDS = {
  follow: "Access in Drive follows Frapp",
  review: "Review access in Drive",
  turnOn: "Turn on",
  turnedOn: "Access in Drive follows Frapp",
  turnedOff: "Turned off. Nobody's access in Drive changed.",
  losing: "Losing access",
  nobodyLoses: "Nobody loses access.",
  getting: "Getting access",
  nobodyGets: "Everyone already has the right access.",
  noAccount: "No Google account",
  checking: "Checking who can open each folder",
  search: "Search",
  failed: "Couldn't check access in Drive",
  turnOnFailed: "Couldn't turn it on",
  turnOffFailed: "Couldn't turn it off",
  changed: "Access has changed. Look at the list again.",
  editorTitle: "Make Frapp an Editor first",
  editorLine: "In Google Drive, change this address from Viewer to Editor.",
  copyAddress: "Copy address",
  checkAgain: "Check again",
} as const;

/** More folders than this open as a list instead of being named on the line. */
const NAMED = 2;

/** What stops Frapp, as the row under the switch and the review say it. */
const PROBLEM_LINES: Record<Exclude<DriveAccessProblem, "folder">, string> = {
  make_editor: "Make Frapp an Editor of the folder in Google Drive",
  shared_drive: "Connect a folder that isn't in a shared drive",
  no_access: "Frapp can't see it in Google Drive",
  nobody: "No one here has signed in with Google yet",
  waiting: "Waiting for the folder to sync",
  google: "Google Drive isn't answering. Frapp keeps trying.",
};

export function driveAccessProblemLine(
  problem: DriveAccessProblem,
  folder: string | null = null,
): string {
  if (problem !== "folder") return PROBLEM_LINES[problem];
  return folder
    ? `Google won't let Frapp change ${folder}`
    : "Google won't let Frapp change one folder";
}

/** "18 of 54 folders"; null before they are counted. */
export function driveFoldersDone({
  folders_done,
  folders_total,
}: Pick<DriveAccess, "folders_done" | "folders_total">): string | null {
  if (folders_total === 0) return null;
  return `${folders_done.toLocaleString("en-US")} of ${countOf(folders_total, "folder")}`;
}

/** Whoever Google won't share with, whose officers they have to sort it out. */
function refusedLine(
  refused: DriveAccess["refused"],
  nameOf: (userId: string) => string | null,
): string {
  const names = refused.map((each) =>
    each.user_id
      ? (nameOf(each.user_id) ?? each.address ?? "a member")
      : `${each.role_name ?? "a role"}'s email`,
  );
  return `Google won't share with ${whoCanSummary(names, NAMED)}`;
}

/** Whether someone has to do something before Drive matches Frapp. */
export function driveAccessWarns(access: DriveAccess): boolean {
  if (access.state !== "on") return false;
  return (
    access.problem !== null || (!access.updating && access.refused.length > 0)
  );
}

/**
 * The line under the switch once it is on: how it is going. `nameOf` is the
 * chapter's own names, by user.
 */
export function driveAccessLine(
  access: DriveAccess,
  nameOf: (userId: string) => string | null,
  now: Date = new Date(),
): string | null {
  if (access.state !== "on") return null;
  if (access.problem) {
    return driveAccessProblemLine(access.problem, access.problem_folder);
  }
  if (access.updating) {
    return ["Updating access", driveFoldersDone(access)]
      .filter(Boolean)
      .join(" · ");
  }
  if (access.refused.length > 0) return refusedLine(access.refused, nameOf);
  return formatActedLabel("Checked", access.checked_at, now);
}

/** One person, role or link in the review, as its row is drawn. */
export interface DriveAccessRow {
  key: string;
  lead:
    | { kind: "face"; userId: string }
    | { kind: "role"; color: string | null }
    | { kind: "symbol"; symbol: "link" | "email" | "people" };
  title: string;
  line: string | null;
  value: string | null;
  /** What the row opens: its folders. Null when its line names them all. */
  folders: { id: string; name: string; can: string | null }[] | null;
}

export interface DriveAccessRows {
  losing: DriveAccessRow[];
  getting: DriveAccessRow[];
  noAccount: DriveAccessRow[];
}

const EVERY_FOLDER = "Every folder";
const CAN = { reader: "View", writer: "Edit" } as const;

/** The review's three lists. `nameOf` is the chapter's own names, by user. */
export function driveAccessRows(
  review: Pick<DriveAccessReview, "losing" | "getting" | "no_account">,
  nameOf: (userId: string) => string | null,
): DriveAccessRows {
  const names = (folders: readonly Folder[]) =>
    whoCanSummary(
      folders.map((each) => each.name),
      NAMED,
    );
  return {
    losing: review.losing.map((each, at) => {
      const address = each.address || "A Google account";
      const member = each.user_id ? nameOf(each.user_id) : null;
      const who = {
        member: member ? null : "Member",
        role: `${each.role_name ?? "A role"}'s email`,
        account: "Not a member",
        group: "Google group",
        domain: null,
        link: null,
      }[each.kind];
      const title = {
        member: member ?? address,
        role: address,
        account: address,
        group: each.address || "A Google group",
        domain: `Anyone at ${address}`,
        link: "Anyone with the link",
      }[each.kind];
      const lost = each.every_folder
        ? EVERY_FOLDER
        : each.folders.length > 0
          ? names(each.folders)
          : null;
      const lowered =
        each.view_only.length > 0
          ? `Can only view ${names(each.view_only)}`
          : null;
      const unnamed =
        (!each.every_folder && each.folders.length > NAMED) ||
        each.view_only.length > NAMED;
      return {
        // A member can have several accounts, and an account no address.
        key: `${each.user_id ?? each.role_id ?? each.kind}:${each.address || at}`,
        lead:
          each.kind === "member" && each.user_id
            ? { kind: "face", userId: each.user_id }
            : {
                kind: "symbol",
                symbol:
                  each.kind === "link"
                    ? "link"
                    : each.kind === "group" || each.kind === "domain"
                      ? "people"
                      : "email",
              },
        title,
        line: [who, lost, lowered].filter(Boolean).join(" · ") || null,
        value: null,
        folders: unnamed
          ? [
              ...each.folders.map(({ id, name }) => ({ id, name, can: null })),
              ...each.view_only.map(({ id, name }) => ({
                id,
                name,
                can: CAN.reader,
              })),
            ]
          : null,
      };
    }),
    getting: review.getting.map((each) => {
      const people = each.user_ids.length;
      const only = people === 1 ? nameOf(each.user_ids[0]!) : null;
      const line = [
        people > 0 ? (only ?? countOf(people, "member")) : null,
        each.email,
      ];
      return {
        key: each.id ?? each.kind,
        lead: { kind: "role", color: each.color },
        title: each.name,
        line: line.filter(Boolean).join(", ") || null,
        value: each.every_folder
          ? EVERY_FOLDER
          : countOf(each.folders.length, "folder"),
        folders: each.folders.map(({ id, name, can }) => ({
          id,
          name,
          can: CAN[can],
        })),
      };
    }),
    noAccount: review.no_account.map((each) => ({
      key: each.user_id ?? each.role_id ?? each.address ?? "",
      lead: each.user_id
        ? { kind: "face", userId: each.user_id }
        : { kind: "symbol", symbol: "email" },
      title: (each.user_id && nameOf(each.user_id)) || each.address || "Member",
      line: each.role_name,
      value: null,
      folders: null,
    })),
  };
}

/** How many names before the review can be searched. */
const SEARCHED_FROM = 20;

/** Whether the review is long enough to search. */
export function driveAccessSearched({
  losing,
  noAccount,
}: DriveAccessRows): boolean {
  return losing.length + noAccount.length > SEARCHED_FROM;
}

/** The rows whose name, line or folders hold what was typed. */
export function searchDriveAccessRows(
  rows: DriveAccessRows,
  query: string,
): DriveAccessRows {
  const found = (row: DriveAccessRow) =>
    matchesWordStarts(
      [row.title, row.line, ...(row.folders ?? []).map((each) => each.name)]
        .filter(Boolean)
        .join(" "),
      query,
    );
  return {
    losing: rows.losing.filter(found),
    getting: rows.getting.filter(found),
    noAccount: rows.noAccount.filter(found),
  };
}
