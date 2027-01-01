"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { MINUTES_READERS_COPY, can, mayDoToDocument } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { onFirstTry } from "./first-try";
import { fileLevel, fileMenu } from "./resource-menu";
import { useDocumentFolders, useUpdateDocument } from "./use-documents";
import { useMyPermissions } from "./use-user";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import type { MeetingMinutes } from "./use-meetings";
import {
  menuFolderOf,
  useResourcesData,
  type ResourceDocumentRow,
  type ResourcesData,
} from "./resources-view";

/**
 * Who can read a set of minutes, on the minutes' own page (#7891, step B of
 * #7889): the Readers pill and its list, and the lock chip on posted
 * minutes. Worked out once here so web's and the phone's editors say the
 * same thing about the same set.
 *
 * The numbers are the server's (`GET /v1/meetings/:id/readers`, step A): the
 * read rule run over the chapter, so the count a secretary sees before
 * posting is the number who can open them. Ticking a group adds it for this
 * set only: on a draft through the minutes (`readers_added`, saved on the
 * version the editor holds), and once posted on their Documents row
 * (`also_seen_by`, under the folder's Can manage), since one list is never
 * kept in two places (`meeting.readers_on_row`).
 */

export type MinutesReadersDto = components["schemas"]["MinutesReadersDto"];
type MinutesReaderGroup = components["schemas"]["MinutesReaderGroupDto"];

/** How one group reads in the Readers list. */
type MinutesReaderRowKind =
  /** On the folder's list: ticked; changed from the folder. */
  | "folder"
  /** Kept on the folder for the caller's rank: ticked, fixed. */
  | "always"
  /** Added for this set: ticked, can be taken off. */
  | "added"
  /** Invited, but the folder leaves them out: unticked, can be added. */
  | "invitedOff"
  /** The meeting invites none of them: greyed. */
  | "notInvited";

export type MinutesReaderRow = {
  entry: string;
  label: string;
  /** How many the meeting invites who hold it. */
  count: number;
  kind: MinutesReaderRowKind;
  ticked: boolean;
  /** Ticking it changes this set's readers. */
  tickable: boolean;
  /** The line under its name, or null. */
  detail: string | null;
};

export type MinutesReadersView = {
  /** The Readers pill's words: "Actives", "Everyone in the chapter". */
  name: string;
  /** "Everyone in the chapter can read it.", for the end of posted minutes. */
  sentence: string;
  /** The folder is open to the whole chapter: the open marker, not the lock. */
  open: boolean;
  /** "38 can read: Actives, President, + New members". */
  line: string;
  rows: MinutesReaderRow[];
  /** The folder they're (to be) filed in, or null before there is one. */
  folder: { id: string; name: string } | null;
  /** The last row: the folder's list in words, "Minutes: Actives, President". */
  folderLine: string;
  /** What `readers_added` / `also_seen_by` holds now. */
  added: string[];
};

const ORDER: Record<MinutesReaderRowKind, number> = {
  folder: 0,
  always: 1,
  added: 2,
  invitedOff: 3,
  notInvited: 4,
};

const KIND_OF: Record<MinutesReaderGroup["state"], MinutesReaderRowKind> = {
  on_folder: "folder",
  always: "always",
  added: "added",
  invited_off: "invitedOff",
  not_invited: "notInvited",
};

/** Two names joined, or the first and how many more: "Actives and Exec board", "Actives +2". */
function namesInShort(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names[0]} +${names.length - 1}`;
}

/** Who can read them, as a sentence. */
function readersSentence(
  { total, leaves_out }: Pick<MinutesReadersDto, "total" | "leaves_out">,
  open: boolean,
  names: readonly string[],
): string {
  const C = MINUTES_READERS_COPY;
  // The invite is a ceiling: no list of names is true past it.
  if (leaves_out) return C.someRead(total);
  if (open) return C.everyoneReads;
  const [first] = names;
  if (!first) return C.onlyOfficersRead;
  return C.theyRead(
    names.length > 2
      ? C.moreRoles(first, names.length - 1)
      : names.join(" and "),
  );
}

/**
 * The Readers pill, its list and its words, from step A's answer. Rows go
 * in the order a secretary decides in: who the folder already lets read,
 * who it always keeps, who this set adds, who could be added, and last who
 * the meeting doesn't invite.
 */
export function minutesReadersView(dto: MinutesReadersDto): MinutesReadersView {
  const C = MINUTES_READERS_COPY;
  const open = dto.folder_open_to_everyone;
  const rows: MinutesReaderRow[] = dto.groups
    .map((group): MinutesReaderRow => {
      // A folder open to the whole chapter already lets every invited
      // group read: nothing is left to add, so none reads as addable.
      const kind =
        open && group.state === "invited_off" ? "folder" : KIND_OF[group.state];
      const ticked = kind === "folder" || kind === "always" || kind === "added";
      return {
        entry: group.entry,
        label: group.label ?? C.removedGroup,
        count: group.count,
        kind,
        ticked,
        tickable: kind === "added" || kind === "invitedOff",
        detail:
          kind === "always"
            ? C.alwaysLine
            : kind === "added"
              ? C.addedLine
              : kind === "notInvited"
                ? C.notInvited
                : kind === "folder"
                  ? C.folderLine
                  : null,
      };
    })
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);

  const labels = (kind: MinutesReaderRowKind) =>
    rows.filter((row) => row.kind === kind).map((row) => row.label);
  const onFolder = labels("folder");
  const always = labels("always");
  const added = labels("added");

  // The folder's own names lead; a list of kept tiers alone names those.
  const lead = open ? [C.everyone] : onFolder.length ? onFolder : always;
  const names = [...lead, ...added];
  const name = namesInShort(names) || C.onlyOfficers;
  const listed = open ? [C.everyone] : [...onFolder, ...always];
  const line = C.canRead(
    dto.total,
    [...listed, ...added.map((label) => `+ ${label}`)].join(", "),
  );
  const folderNames = open ? C.everyone : [...onFolder, ...always].join(", ");
  return {
    name,
    sentence: readersSentence(dto, open, names),
    open,
    line,
    rows,
    folder: dto.folder ?? null,
    folderLine: dto.folder
      ? C.folderList(dto.folder.name, folderNames || C.onlyOfficers)
      : C.newFolderList(folderNames || C.onlyOfficers),
    added: [...(dto.readers_added ?? [])],
  };
}

/** The list after ticking or unticking `entry`; null for none. */
export function toggledReaders(
  added: readonly string[],
  entry: string,
): string[] | null {
  const next = added.includes(entry)
    ? added.filter((one) => one !== entry)
    : [...added, entry];
  return next.length > 0 ? next : null;
}

/**
 * Where the minutes are (to be) filed, for the Filed in pill:
 * "Minutes / Chapter Meeting". Null before the chapter has a Minutes folder.
 */
export function minutesFiledIn(
  view: Pick<MinutesReadersView, "folder">,
): string {
  return view.folder?.name ?? MINUTES_READERS_COPY.minutesFolder;
}

const readersKey = (chapterId: string | null | undefined, id: string) =>
  // Not under the meetings key: a save of the words can't change who reads
  // them, so an autosave doesn't count the chapter again. A Readers change
  // reads it again itself (`toggle`).
  ["minutes-readers", chapterId, id] as const;

/** `GET /v1/meetings/:id/readers`. */
function useMinutesReaders(
  meetingId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: readersKey(chapterId, meetingId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/meetings/{id}/readers", {
        signal,
        params: { path: { id: meetingId! } },
      });
      if (error) throw error;
      return data;
    },
    enabled: !!chapterId && !!meetingId && (options?.enabled ?? true),
  });
}

/**
 * The lock chip's words alone (posted minutes, and a draft on its event
 * page): the readers and nothing else, so drawing a chip reads no library.
 * `"coming"` until they are first read, so a page can hold the chip's place.
 */
export function useMinutesReadersView(
  meetingId: string | null | undefined,
  options?: { enabled?: boolean },
): MinutesReadersView | "coming" | null {
  const read = useMinutesReaders(meetingId, options);
  const view = useMemo(
    () => (read.data ? minutesReadersView(read.data) : null),
    [read.data],
  );
  return onFirstTry(read) ? "coming" : view;
}

/** What the minutes' Readers and Filed in pills need, on both apps. */
export type MinutesReadersPicker = {
  status: "loading" | "error" | "ready";
  view: MinutesReadersView | null;
  error: unknown;
  retry: () => void;
  /** Ticking a group changes who reads this set. */
  canChange: boolean;
  /** Edit folder shows: the member manages the folder. */
  canEditFolder: boolean;
  /** Posted minutes' Documents row, for Filed in's move picker. */
  row: ResourceDocumentRow | null;
  /** The library the move picker reads; null on a draft. */
  resources: ResourcesData | null;
  /** Filed in opens the move picker (posted, and the member may move it). */
  canMove: boolean;
  saving: boolean;
  /**
   * Tick or untick a group. Null once it landed; else what to say, in the
   * API's words where it gave some.
   */
  toggle: (entry: string) => Promise<string | null>;
};

/**
 * The Readers picker over one set of minutes. A draft's change goes through
 * `saveReaders`, the editor's own save on the version it holds, so typing
 * meanwhile isn't refused as stale; posted minutes change their Documents
 * row. `saveReaders` is left out where the page doesn't edit.
 *
 * Who manages the folder is read from the folders and permissions on a
 * draft too (both small), so Edit folder doesn't hang on what Resources
 * happened to cache; what Resources opens with is read only once posted, for
 * the row and Move.
 */
export function useMinutesReadersPicker(
  meeting: Pick<MeetingMinutes, "id" | "status">,
  saveReaders?: (list: string[] | null) => Promise<boolean>,
): MinutesReadersPicker {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const posted = meeting.status === "posted";
  const read = useMinutesReaders(meeting.id);
  const folders = useDocumentFolders();
  const permissions = useMyPermissions().data?.permissions as
    string[] | undefined;
  // The Documents row is read only once posted: a draft has none yet.
  const resources = useResourcesData({ enabled: posted });
  const updateRow = useUpdateDocument();
  const [saving, setSaving] = useState(false);

  const view = useMemo(
    () => (read.data ? minutesReadersView(read.data) : null),
    [read.data],
  );
  const row = posted
    ? (resources.index?.documents.find(
        (doc) => doc.meeting_id === meeting.id,
      ) ?? null)
    : null;
  const folderRow = view?.folder
    ? (folders.data ?? []).find((folder) => folder.id === view.folder!.id)
    : undefined;
  const level = view?.folder
    ? fileLevel(folderRow, {
        manages: can("chapter_docs:manage", permissions),
      })
    : null;
  const { userId, uploads } = resources.viewer;
  const canChange = posted
    ? !!row && mayDoToDocument("readers", row, { userId, level, uploads })
    : !!saveReaders;

  async function toggle(entry: string): Promise<string | null> {
    const cantSave = MINUTES_READERS_COPY.cantSave;
    if (!view || !canChange) return cantSave;
    const next = toggledReaders(view.added, entry);
    setSaving(true);
    try {
      if (posted) {
        if (!row) return cantSave;
        await updateRow.mutateAsync({ id: row.id, also_seen_by: next });
      } else if (!(await saveReaders!(next))) {
        return cantSave;
      }
      await queryClient.invalidateQueries({
        queryKey: readersKey(chapterId, meeting.id),
      });
      return null;
    } catch (error) {
      return errorCopy(error, cantSave, { serverWritesForMembers: true });
    } finally {
      setSaving(false);
    }
  }

  return {
    status: view ? "ready" : read.isError ? "error" : "loading",
    view,
    error: read.error,
    retry: () => void read.refetch(),
    canChange,
    canEditFolder: level === "manage",
    row,
    resources: posted ? resources : null,
    canMove:
      posted &&
      !!row &&
      !!resources.index &&
      fileMenu(row, {
        folder: menuFolderOf(resources.index, row),
        folders: resources.folderRows,
        viewer: resources.viewer,
      }).some((entry) => entry.action === "move"),
    saving,
    toggle,
  };
}
