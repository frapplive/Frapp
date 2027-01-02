import { isDriveFolderCopy } from "@repo/validation";
import { failureLine } from "./error-copy";
import { useState } from "react";
import {
  selectChannelAccessOptions,
  type ChannelAccessOption,
} from "./channel-access";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import {
  ACCESS_WORDS,
  fileAccessBody,
  folderAccessState,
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
) {
  // Null until something is ticked: `locked` may still be on its way.
  const [own, setOwn] = useState<readonly string[] | null>(start);
  const picked = own ?? locked;
  const fixed = new Set(locked.map((entry) => entry.toLowerCase()));
  return {
    picked,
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

/**
 * A file's Permissions (3C9, #7301): the same as its folder, or only the
 * tiers and roles picked, of those who see the folder (`chapter-docs.md`
 * § Who can see). The tiers the member can't leave off (`locked`) are
 * ticked and fixed.
 */
export function useFileAccessForm({
  doc,
  locked,
  save,
  onSaved,
}: {
  doc: { id: string; who_can_see: string[] | null };
  locked: readonly string[];
  /** `useSetDocumentAccess()`. */
  save: ReturnType<typeof useSetDocumentAccess>;
  /** The save's line for a toast; the caller closes the form. */
  onSaved: (line: string) => void;
}) {
  const [mode, setMode] = useState<"folder" | "only">(
    doc.who_can_see === null ? "folder" : "only",
  );
  const { picked, ...picks } = useAccessPicks(doc.who_can_see, locked);
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  const submit = () => {
    setFailure(null);
    save.mutate(
      {
        id: doc.id,
        who_can_see: fileAccessBody(mode === "folder" ? null : picked, locked),
      },
      {
        onSuccess: () => onSaved(ACCESS_WORDS.saved),
        onError: (error) =>
          setFailure(
            actionFailure(
              error,
              failureLine(error, ACCESS_WORDS.cantSave, {
                serverWritesForMembers: true,
              }),
            ),
          ),
      },
    );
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
    submit,
  };
}
