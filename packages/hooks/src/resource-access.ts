"use client";

import { failureLine } from "./error-copy";
import { useState } from "react";
import { statusOf } from "@repo/api-sdk";
import type { FolderLevel } from "@repo/validation";
import {
  channelAccessChapterReach,
  channelAccessReach,
  peopleCount,
  type ChannelAccessOption,
} from "./channel-access";
import type { useSetFolderLevels } from "./use-documents";
import { RESOURCE_MENU_LABELS } from "./resource-menu";
import { useKeptFormDraft, useOpeningDraft } from "./kept-drafts";
import { useCountsAsUnsaved } from "./unsaved-guard";
import { actionFailure, useSaveFailure } from "./use-failure-line";

/**
 * A folder's Permissions (cutover 3C9, #7301; boards R4Access,
 * R4Levels, R4Phones): one row per tier and role, each at No access, Can
 * view, Can edit or Can manage, and "Everyone else" at Can view or No
 * access. Worked out once so web's pane and the phone's screen draw the
 * same rows, and the save sends what the API stores
 * (`settledFolderAccess` in `document-access.ts`;
 * `chapter-docs.md` § Folder levels).
 *
 * Pledge classes may still sit on a folder's list from before groups were
 * removed (Paul, 2026-11-30): they get no row, and a save keeps them on
 * the list as they were.
 */

/** A row's level; "none" only while Everyone else has No access. */
export type AccessLevel = "none" | FolderLevel;

/** "Everyone else": the whole chapter can view, or only the rows can. */
export type EveryoneElse = "view" | "none";

export type AccessRow = {
  entry: string;
  name: string;
  kind: "tier" | "role";
  color: string | null;
  level: AccessLevel;
  /**
   * Why this row can't be changed, or can't go below Can view: a tier at or
   * above the member's own always sees the folder (`kept_tiers`), and one
   * that outranks them keeps its level (`outranking`). Null when it's free.
   */
  fixed: string | null;
  /** The lowest level it may take: "view" for a kept tier. */
  floor: AccessLevel;
  /** Ranks above the member: its level can't change at all. */
  locked: boolean;
};

export type FolderLists = {
  who_can_see: readonly string[] | null;
  can_edit: readonly string[];
  can_manage: readonly string[];
};

export type AccessState = {
  everyoneElse: EveryoneElse;
  rows: AccessRow[];
  /**
   * Entries with no row, kept by a save as they were: a pledge class, or a
   * role nobody is given by hand (Everyone), on each list it was on.
   */
  kept: string[];
  keptEdit: string[];
  keptManage: string[];
};

export const ACCESS_WORDS = {
  /** A folder's or a file's: the page is named as the menu row that opens it. */
  title: RESOURCE_MENU_LABELS.access,
  everyoneElse: "Everyone else",
  tiers: "Tiers",
  roles: "Roles",
  levels: {
    none: "No access",
    view: "Can view",
    edit: "Can edit",
    manage: "Can manage",
  } satisfies Record<AccessLevel, string>,
  /** What each level lets someone do (R4Levels). */
  levelLines: {
    none: "Doesn't see the folder",
    view: "Opens and downloads its files",
    edit: "Adds files and folders, renames, moves and deletes them",
    manage: "Also pins it and changes these lists",
  } satisfies Record<AccessLevel, string>,
  alwaysSees: "Always sees it: at or above your tier",
  ranksAbove: "Ranks above you",
  coversInside: (count: number) =>
    `Covers the ${count.toLocaleString("en-US")} ${count === 1 ? "folder" : "folders"} inside`,
  saved: "Saved",
  savedInside: (changed: number, kept: number) => {
    const parts = [
      `Saved. ${changed.toLocaleString("en-US")} ${changed === 1 ? "folder" : "folders"} inside took the new lists`,
    ];
    if (kept > 0) {
      parts.push(
        `${kept.toLocaleString("en-US")} kept ${kept === 1 ? "its" : "their"} own`,
      );
    }
    return parts.join(", ");
  },
  cantSave: "Couldn't save permissions",
  changedMeanwhile:
    "Someone changed these lists while you had them open. Here they are now; make your change again.",
  loading: "Loading permissions",
  cantLoad: "Permissions didn't load",
  /** A file's own list (3C9): follows its folder, or narrows it. */
  sameAsFolder: "Same as its folder",
  sameAsFolderLine: "Whoever can see the folder can see the file",
  onlyThese: "Only these",
  onlyTheseLine: "Of those who can see its folder",
  noOptions: "Your tier can't set who sees a file.",
  /** Google Drive has no way to close one file to people in its folder. */
  opensWithFolder:
    "Google Drive opens this file for everyone who can open its folder.",
  /** The footer (#7891): how many can open the folder as the rows stand. */
  peopleCanOpen: (count: number) => `${peopleCount(count)} can open it`,
  /** Under Everyone else when the rows already cover the whole chapter. */
  everyoneElseNobody: "Nobody else",
} as const;

function lower(list: readonly string[] | null | undefined): Set<string> {
  return new Set((list ?? []).map((entry) => entry.toLowerCase()));
}

/** The level a folder's lists give one entry. */
function levelOf(entry: string, lists: FolderLists): AccessLevel {
  const key = entry.toLowerCase();
  if (lower(lists.can_manage).has(key)) return "manage";
  if (lower(lists.can_edit).has(key)) return "edit";
  if (lists.who_can_see === null || lower(lists.who_can_see).has(key)) {
    return "view";
  }
  return "none";
}

/**
 * The rows as a folder's lists draw them, tiers first, then roles, each in
 * the order the access options list them (the chapter's own order).
 */
export function folderAccessState(
  lists: FolderLists,
  options: readonly ChannelAccessOption[],
  rank: { keptTiers: readonly string[]; outranking: readonly string[] },
): AccessState {
  const kept = lower(rank.keptTiers);
  const above = lower(rank.outranking);
  const rows: AccessRow[] = [];
  const shown = new Set<string>();
  for (const kind of ["tier", "role"] as const) {
    for (const option of options) {
      if (option.kind !== kind) continue;
      const key = option.entry.toLowerCase();
      // A role nobody is given by hand (Everyone, which every member holds)
      // gets no row: on a closed folder it would open it to the chapter. A
      // list that names it keeps it as it was.
      if (option.hidden) continue;
      const locked = above.has(key);
      const keptTier = kept.has(key);
      // A kept tier is on every list a save writes (`settledFolderAccess`),
      // so on a closed folder it sees it whatever the stored lists say.
      const stored = levelOf(option.entry, lists);
      const level = keptTier && stored === "none" ? "view" : stored;
      shown.add(key);
      rows.push({
        entry: option.entry,
        name: option.name,
        kind,
        color: option.color,
        level,
        locked,
        floor: keptTier ? "view" : "none",
        fixed: locked
          ? ACCESS_WORDS.ranksAbove
          : keptTier
            ? ACCESS_WORDS.alwaysSees
            : null,
      });
    }
  }
  const unshown = (list: readonly string[] | null) =>
    (list ?? []).filter((entry) => !shown.has(entry.toLowerCase()));
  return {
    everyoneElse: lists.who_can_see === null ? "view" : "none",
    rows,
    kept: unshown(lists.who_can_see),
    keptEdit: unshown(lists.can_edit),
    keptManage: unshown(lists.can_manage),
  };
}

const ORDER: Record<AccessLevel, number> = {
  none: 0,
  view: 1,
  edit: 2,
  manage: 3,
};

/**
 * The levels a row offers. While Everyone else can view, nobody is below
 * Can view, so No access isn't offered; a kept tier never goes below Can
 * view; a row that outranks the member offers only its own level.
 */
export function rowLevels(
  row: AccessRow,
  everyoneElse: EveryoneElse,
): AccessLevel[] {
  if (row.locked) return [row.level];
  const floor =
    everyoneElse === "view"
      ? Math.max(ORDER.view, ORDER[row.floor])
      : ORDER[row.floor];
  return (["none", "view", "edit", "manage"] as const).filter(
    (level) => ORDER[level] >= floor,
  );
}

/** The level a row shows: Can view at least while Everyone else can view. */
export function shownLevel(
  row: AccessRow,
  everyoneElse: EveryoneElse,
): AccessLevel {
  if (everyoneElse === "view" && row.level === "none") return "view";
  return row.level;
}

/** One row set to `level`; a locked row stays as it was. */
export function withRowLevel(
  state: AccessState,
  entry: string,
  level: AccessLevel,
): AccessState {
  return {
    ...state,
    rows: state.rows.map((row) =>
      row.entry === entry && !row.locked ? { ...row, level } : row,
    ),
  };
}

/**
 * Everyone else changed. To No access, the rows that read Can view only
 * because everyone could keep it, so nobody drops out by surprise; to Can
 * view, nothing needs to change.
 */
export function withEveryoneElse(
  state: AccessState,
  everyoneElse: EveryoneElse,
): AccessState {
  if (everyoneElse === state.everyoneElse) return state;
  return {
    ...state,
    everyoneElse,
    rows:
      everyoneElse === "none"
        ? state.rows.map((row) =>
            row.level === "none" ? { ...row, level: "view" } : row,
          )
        : state.rows,
  };
}

/** What `PUT /v1/documents/folders/{id}/access` takes for this state. */
export function folderAccessBody(state: AccessState): {
  who_can_see: string[] | null;
  can_edit: string[];
  can_manage: string[];
} {
  const at = (level: AccessLevel) =>
    state.rows.filter((row) => row.level === level).map((row) => row.entry);
  return {
    who_can_see:
      state.everyoneElse === "view"
        ? null
        : [
            ...state.rows
              .filter((row) => row.level !== "none")
              .map((row) => row.entry),
            ...state.kept,
          ],
    can_edit: [...at("edit"), ...state.keptEdit],
    can_manage: [...at("manage"), ...state.keptManage],
  };
}

/** Whether two lists name the same tiers and roles; null is everyone. */
export const sameEntries = (
  a: readonly string[] | null,
  b: readonly string[] | null,
): boolean =>
  a === null || b === null
    ? a === b
    : [...lower(a)].sort().join(",") === [...lower(b)].sort().join(",");

/** Whether the state saves anything different from the folder's lists. */
export function folderAccessChanged(
  state: AccessState,
  lists: FolderLists,
): boolean {
  const body = folderAccessBody(state);
  return !(
    sameEntries(body.who_can_see, lists.who_can_see) &&
    sameEntries(body.can_edit, lists.can_edit) &&
    sameEntries(body.can_manage, lists.can_manage)
  );
}

/** The folders inside one, by their full names ("Rush / Flyers" in "Rush"). */
export function foldersInsideCount(
  name: string,
  folders: readonly { name: string }[],
): number {
  const prefix = `${name} / `.toLowerCase();
  return folders.filter((folder) =>
    folder.name.toLowerCase().startsWith(prefix),
  ).length;
}

/**
 * A file's own list (3C9 for a file, #3642): `null` follows its folder; a
 * list narrows it, always keeping the tiers the member can't leave off
 * (`always`, shown fixed).
 */
export function fileAccessBody(
  picked: readonly string[] | null,
  always: readonly string[],
): string[] | null {
  if (picked === null) return null;
  return [...new Set([...picked, ...always])];
}

/** The lists as one comparable key, ignoring case and order. */
function folderListsKey(lists: FolderLists): string {
  const sorted = (list: readonly string[] | null) =>
    list === null ? null : [...lower(list)].sort();
  return JSON.stringify([
    sorted(lists.who_can_see),
    sorted(lists.can_edit),
    sorted(lists.can_manage),
  ]);
}

/** What is kept of a form left unsaved, and the lists it was changed from. */
type FolderAccessDraft = { state: AccessState; covers: boolean; read: string };

/**
 * A folder's Permissions as a form, for both apps: the rows, the
 * "Covers the N folders inside" switch, and the save.
 *
 * The API refuses a save only when the lists move during its own request
 * (409), so the form also holds the lists as it opened them, re-reads them
 * before saving, and saves nothing when they changed meanwhile: it says so
 * and shows them as they are now. The message stays while the new rows
 * replace the old ones.
 *
 * `start` is the rows for the folder's lists as last read; the caller works
 * it out each render, so a re-read reaches the form.
 *
 * `keep` holds what was changed when the form goes, for when it is opened
 * again: web's, whose pane something else can take. Left out, it goes with
 * its screen.
 */
export function useFolderAccessForm({
  folder,
  start,
  inside,
  save,
  reread,
  tell,
  onSaved,
  keep = false,
}: {
  folder: { id: string } & FolderLists;
  start: AccessState;
  /** How many folders sit inside it. */
  inside: number;
  /** `useSetFolderLevels()`. */
  save: ReturnType<typeof useSetFolderLevels>;
  /** Reads the folders again (`useRereadFolders()`). */
  reread: () => Promise<{
    data?: readonly ({ id: string } & FolderLists)[] | undefined;
  }>;
  /** The save's line, said wherever the member is by then. */
  tell: (line: string) => void;
  /** Closes the form, if it is still there. */
  onSaved: () => void;
  keep?: boolean;
}) {
  const form = keep ? `folder-access:${folder.id}` : null;
  const opening = useOpeningDraft<FolderAccessDraft>(form);
  const [state, setState] = useState(opening?.state ?? start);
  const [covers, setCovers] = useState(opening?.covers ?? inside > 0);
  const { failure, movePage, clear, say } = useSaveFailure(
    "resource-access: folder not saved",
    folder.id,
  );
  const changed = folderAccessChanged(state, folder) || covers !== inside > 0;
  useCountsAsUnsaved(changed);
  const [read, setRead] = useState(
    () => opening?.read ?? folderListsKey(folder),
  );
  const kept = useKeptFormDraft<FolderAccessDraft | null>(
    form,
    true,
    changed ? { state, covers, read } : null,
    { restoredAtMount: opening !== undefined },
  );
  // Set when the lists moved under the form: the next read replaces it.
  const [stale, setStale] = useState(false);
  const [checking, setChecking] = useState(false);

  const now = folderListsKey(folder);
  if (stale && now !== read) {
    setRead(now);
    setState(start);
    setStale(false);
  }

  const changedMeanwhile = () => {
    // Never offered again as it stands: the form shows the new lists first.
    say({ line: ACCESS_WORDS.changedMeanwhile, retry: false });
    setStale(true);
    kept.release();
  };

  const submit = async () => {
    if (save.isPending || checking) return;
    clear();
    setChecking(true);
    kept.hold();
    let fresh: (FolderLists & { id: string }) | undefined;
    try {
      const again = await reread();
      fresh = again.data?.find((row) => row.id === folder.id);
    } finally {
      setChecking(false);
    }
    if (fresh && folderListsKey(fresh) !== read) {
      changedMeanwhile();
      return;
    }
    const includeInside = inside > 0 && covers;
    const done = (line: string) => {
      kept.drop();
      tell(line);
      movePage(onSaved);
    };
    if (!folderAccessChanged(state, folder) && !includeInside) {
      done(ACCESS_WORDS.saved);
      return;
    }
    // A promise, not `mutate`'s callbacks, which are dropped if the form has
    // gone by the time it answers.
    try {
      const saved = await save.mutateAsync({
        id: folder.id,
        ...folderAccessBody(state),
        include_folders_inside: includeInside,
      });
      done(
        includeInside
          ? ACCESS_WORDS.savedInside(
              saved.folders_inside_changed,
              saved.folders_inside_kept,
            )
          : ACCESS_WORDS.saved,
      );
    } catch (error) {
      if (statusOf(error) === 409) {
        changedMeanwhile();
        return;
      }
      kept.release();
      say(
        actionFailure(
          error,
          failureLine(error, ACCESS_WORDS.cantSave, {
            serverWritesForMembers: true,
          }),
        ),
        () => void submit(),
      );
    }
  };

  return {
    state,
    setRow: (entry: string, level: AccessLevel) =>
      setState((current) => withRowLevel(current, entry, level)),
    setEveryoneElse: (next: EveryoneElse) =>
      setState((current) => withEveryoneElse(current, next)),
    covers,
    setCovers,
    failure,
    pending: save.isPending || checking,
    submit: () => void submit(),
    changed,
    /** It opened on changes that were left unsaved. */
    restored: kept.restored && changed,
    /** Back to the folder's lists as last read. */
    discard: () => {
      kept.discard();
      setRead(now);
      setState(start);
      setCovers(inside > 0);
      setStale(false);
    },
  };
}

/** One part of who "Everyone else" covers: "New members 9". */
export type AudiencePart = { name: string; count: number };

export type FolderAudienceCounts = {
  /** How many people can open the folder as the rows stand: the footer. */
  total: number;
  /**
   * Who "Everyone else" names, by the roles they hold that have no row
   * above No access ("New members 9 · Alumni 41"), and "Others" for the
   * rest; empty when the rows cover everyone.
   */
  everyoneElse: AudiencePart[];
  /** How many "Everyone else" names, each counted once. */
  everyoneElseCount: number;
};

/** "Others": people Everyone else covers who hold no role without a row. */
const EVERYONE_ELSE_OTHERS = "Others";

/**
 * Who the folder's rows let in, counted on the client from what the editor
 * already loads (`access-options` carries each option's `user_ids`), each
 * person counted once (`channelAccessReach`). With Everyone else at Can
 * view, the whole chapter; else everyone holding a row above No access.
 * Each person Everyone else covers is named once, under the first role row
 * at No access they hold, in the rows' order, or under "Others". Someone
 * who passes only as an `*` holder on no listed entry isn't counted (the
 * President is normally in the top tier, which every list keeps).
 */
export function folderAudienceCounts(
  state: Pick<AccessState, "everyoneElse" | "rows" | "kept">,
  options: readonly ChannelAccessOption[],
): FolderAudienceCounts {
  const byEntry = new Map(options.map((option) => [option.entry, option]));
  const listed = [
    ...state.rows.filter((row) => row.level !== "none").map((row) => row.entry),
    ...state.kept,
  ];
  const inside = new Set(
    listed.flatMap((entry) => byEntry.get(entry)?.user_ids ?? []),
  );
  const chapter = new Set(options.flatMap((option) => option.user_ids));
  const outside = new Set([...chapter].filter((id) => !inside.has(id)));
  const parts: AudiencePart[] = [];
  const named = new Set<string>();
  for (const row of state.rows) {
    if (row.kind !== "role" || row.level !== "none") continue;
    const ids = (byEntry.get(row.entry)?.user_ids ?? []).filter(
      (id) => outside.has(id) && !named.has(id),
    );
    if (ids.length === 0) continue;
    ids.forEach((id) => named.add(id));
    parts.push({ name: row.name, count: ids.length });
  }
  const others = outside.size - named.size;
  if (others > 0) parts.push({ name: EVERYONE_ELSE_OTHERS, count: others });
  return {
    total:
      state.everyoneElse === "view"
        ? channelAccessChapterReach(options)
        : channelAccessReach(listed, options),
    everyoneElse: parts,
    everyoneElseCount: outside.size,
  };
}

/**
 * The line under Everyone else, on both apps: who it covers, or that the
 * rows already cover the whole chapter.
 */
export function everyoneElseLine(counts: FolderAudienceCounts): string {
  return counts.everyoneElse.length > 0
    ? audiencePartsLine(counts.everyoneElse)
    : ACCESS_WORDS.everyoneElseNobody;
}

/** "New members 9 · Alumni 41 · Others 2". */
export function audiencePartsLine(parts: readonly AudiencePart[]): string {
  return parts
    .map((part) => `${part.name} ${part.count.toLocaleString("en-US")}`)
    .join(" · ");
}
