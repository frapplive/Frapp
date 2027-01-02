import { isDriveFolderCopy } from "@repo/validation";
import { failureLine } from "./error-copy";
import { useState } from "react";
import {
  selectChannelAccessOptions,
  type ChannelAccessOption,
} from "./channel-access";
import { useKeptFormDraft, useOpeningDraft } from "./kept-drafts";
import { useCountsAsUnsaved } from "./unsaved-guard";
import { actionFailure, useSaveFailure } from "./use-failure-line";
import {
  ACCESS_WORDS,
  fileAccessBody,
  folderAccessState,
  sameEntries,
  type AccessLevel,
  type AccessRow,
  type AccessState,
  type FolderLists,
} from "./resource-access";
import type {
  documentAccessChoices,
  useSetDocumentAccess,
} from "./use-documents";

/**
 * What Resources' Permissions screens do above their drawing
 * (3C9, #7301), worked out once for web's pane and the phone's pushed
 * screen. The rows themselves are `resource-access.ts`'s.
 */

/** A picker's options for `levels`, each with what it lets someone do. */
export function accessLevelOptions<T extends AccessLevel>(
  levels: readonly T[],
) {
  return levels.map((level) => ({
    value: level,
    label: ACCESS_WORDS.levels[level],
    detail: ACCESS_WORDS.levelLines[level],
  }));
}

/** The folder form's rows of one kind (tiers, or roles). */
export function accessRowsOf(
  state: AccessState,
  kind: AccessRow["kind"],
): AccessRow[] {
  return state.rows.filter((row) => row.kind === kind);
}

/**
 * The folder form's first state, from `GET /v1/documents/access-options`:
 * its rows, and which tiers it keeps or can't change.
 */
export function folderAccessStart(
  folder: FolderLists,
  options: {
    options?: unknown;
    kept_tiers: readonly string[];
    outranking: readonly string[];
  },
): AccessState {
  return folderAccessState(
    folder,
    selectChannelAccessOptions(options.options),
    {
      keptTiers: options.kept_tiers,
      outranking: options.outranking,
    },
  );
}

/** Why a file can't have a list of its own; null when it can. */
export function fileLimitLine(
  doc: Parameters<typeof isDriveFolderCopy>[0],
  choices: Pick<ReturnType<typeof documentAccessChoices>, "canLimit">,
  driveFollows: boolean,
): string | null {
  if (!choices.canLimit) return ACCESS_WORDS.noOptions;
  return driveFollows && isDriveFolderCopy(doc)
    ? ACCESS_WORDS.opensWithFolder
    : null;
}

/** What a file's own list may name: the tiers and roles a member is given. */
export function fileAccessOptions(
  choices: ReturnType<typeof documentAccessChoices>,
): ChannelAccessOption[] {
  return choices.options.filter(
    (option) =>
      (option.kind === "tier" || option.kind === "role") && !option.hidden,
  );
}

/**
 * The tiers and roles ticked for one file, starting from `start` or from the
 * ones the member can't leave off (`locked`), which stay ticked and fixed.
 */
export function useAccessPicks(
  start: readonly string[] | null,
  locked: readonly string[],
  /** What it was left holding, in place of `start`. */
  opening: readonly string[] | null = start,
) {
  // Null until something is ticked: `locked` may still be on its way.
  const [own, setOwn] = useState<readonly string[] | null>(opening);
  const picked = own ?? locked;
  const fixed = new Set(locked.map((entry) => entry.toLowerCase()));
  return {
    picked,
    /** What was ticked by hand, to open on again; null before anything was. */
    own,
    reset: () => setOwn(start),
    /** An entry the member can't leave off: ticked and fixed. */
    isFixed: (entry: string) => fixed.has(entry.toLowerCase()),
    isPicked: (entry: string) =>
      fixed.has(entry.toLowerCase()) || picked.includes(entry),
    setPicked: (entry: string, on: boolean) =>
      setOwn((held) =>
        on
          ? [...(held ?? locked), entry]
          : (held ?? locked).filter((other) => other !== entry),
      ),
  };
}

/** What is kept of a file's form left unsaved. */
type FileAccessDraft = {
  mode: "folder" | "only";
  own: readonly string[] | null;
};

/**
 * A file's Permissions (3C9, #7301): the same as its folder, or only the
 * tiers and roles picked, of those who see the folder (`chapter-docs.md`
 * § Who can see). The tiers the member can't leave off (`locked`) are
 * ticked and fixed. `keep` is as a folder's (`useFolderAccessForm`).
 */
export function useFileAccessForm({
  doc,
  locked,
  save,
  tell,
  onSaved,
  keep = false,
}: {
  doc: { id: string; who_can_see: string[] | null };
  locked: readonly string[];
  /** `useSetDocumentAccess()`. */
  save: ReturnType<typeof useSetDocumentAccess>;
  /** The save's line, said wherever the member is by then. */
  tell: (line: string) => void;
  /** Closes the form, if it is still there. */
  onSaved: () => void;
  keep?: boolean;
}) {
  const form = keep ? `file-access:${doc.id}` : null;
  const opening = useOpeningDraft<FileAccessDraft>(form);
  const startMode = doc.who_can_see === null ? "folder" : "only";
  const [mode, setMode] = useState(opening?.mode ?? startMode);
  const { picked, own, reset, ...picks } = useAccessPicks(
    doc.who_can_see,
    locked,
    opening?.own,
  );
  const { failure, movePage, clear, say } = useSaveFailure(
    "resource-access: file not saved",
    doc.id,
  );
  const body = fileAccessBody(mode === "folder" ? null : picked, locked);
  const changed =
    mode !== startMode ||
    (body !== null &&
      !sameEntries(body, fileAccessBody(doc.who_can_see, locked)));
  useCountsAsUnsaved(changed);
  const kept = useKeptFormDraft<FileAccessDraft | null>(
    form,
    true,
    changed ? { mode, own } : null,
    { restoredAtMount: opening !== undefined },
  );

  const submit = async () => {
    clear();
    kept.hold();
    // A promise, not `mutate`'s callbacks, which are dropped if the form has
    // gone by the time it answers.
    try {
      await save.mutateAsync({ id: doc.id, who_can_see: body });
      kept.drop();
      tell(ACCESS_WORDS.saved);
      movePage(onSaved);
    } catch (error) {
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
    mode,
    setMode,
    failure,
    pending: save.isPending,
    /** Why Save waits: "Only these" with nothing picked. */
    unmet:
      mode === "only" && picked.length === 0 ? ACCESS_WORDS.onlyThese : null,
    ...picks,
    submit: () => void submit(),
    changed,
    /** It opened on changes that were left unsaved. */
    restored: kept.restored && changed,
    /** Back to who can see it now. */
    discard: () => {
      kept.discard();
      setMode(startMode);
      reset();
    },
  };
}
