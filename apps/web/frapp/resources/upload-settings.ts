"use client";

import { useEffect, useEffectEvent } from "react";
import {
  RESOURCES_WORDS,
  uploadFolderChoices,
  useKeptMemory,
  useKeptView,
  useUploadsOfGoneFolders,
  type ResourcesData,
} from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { clearFailure } from "@repo/ui/web/toast";

/**
 * Files that didn't go up. Taken down as they are sent again, and as the
 * folder or the type changes: its Try again sends them as they were set when
 * they failed, and the form's own as they are set.
 */
export const NOT_UPLOADED = "resource-upload: not uploaded";

/** What is set for the files, and a Drive link not added yet. */
export type UploadSettings = {
  /** The folder picked here, by its id; unset for the one it was opened for. */
  folder?: string | null;
  documentType: string | null;
  link: string;
  /** What is here was for a folder that has gone. */
  gone?: boolean;
};

export const NOTHING_SET: UploadSettings = { documentType: null, link: "" };

/** Kept for the folder Upload was opened for, `""` for the top. */
const keptAs = (folderId: string) => `upload:${folderId}`;

export const useUploadSettings = (folderId: string) =>
  useKeptView<UploadSettings | null>(keptAs(folderId), null);

/**
 * Where Upload opens with no folder asked for: the top, or the first folder
 * of someone who may only add to some. Undefined for who may add nowhere.
 */
const homeOf = (data: ResourcesData) =>
  uploadFolderChoices(
    data.folderRows ?? [],
    data.viewer,
    RESOURCES_WORDS.top,
  )[0];

/**
 * Brings what Upload holds for a folder that has gone to where it opens
 * without one, which then says so. Resources' page does it as it lists the
 * folders, and Upload itself, which can stand beside any page.
 */
export function useBringUploadsHome(data: ResourcesData): void {
  const memory = useKeptMemory();
  const checked = useGateOpen();
  const home = homeOf(data);
  useUploadsOfGoneFolders(
    checked && data.folderRows ? data.folderRows.map(({ id }) => id) : null,
    home && (home.id ?? ""),
    (id, files) => {
      const from = memory.read<UploadSettings | null>(keptAs(id));
      memory.write(keptAs(id), null);
      if (!home || (!files && !from?.link)) return;
      const at = keptAs(home.id ?? "");
      const to = memory.read<UploadSettings | null>(at);
      // Files someone had already sent elsewhere by hand still go there.
      const elsewhere =
        to?.folder === undefined &&
        (data.folderRows ?? []).some((row) => row.id === from?.folder);
      memory.write(at, {
        folder: elsewhere ? from?.folder : to?.folder,
        documentType: to?.documentType ?? from?.documentType ?? null,
        link: to?.link || from?.link || "",
        gone: !elsewhere,
      } satisfies UploadSettings);
      if (files) clearFailure(NOT_UPLOADED);
    },
  );
}

/**
 * Upload open on a folder that has gone moves on to where it opens without
 * one: `move` gets that folder's id, null for the top. `gone` waits for what
 * is still being sent there.
 */
export function useLeaveGoneFolder(
  data: ResourcesData,
  gone: boolean,
  move: (folderId: string | null) => void,
): void {
  const memory = useKeptMemory();
  const leave = useEffectEvent(() => {
    const home = homeOf(data);
    if (!home) return;
    const at = keptAs(home.id ?? "");
    const set = memory.read<UploadSettings | null>(at) ?? NOTHING_SET;
    if (set.folder === undefined) memory.write(at, { ...set, gone: true });
    move(home.id);
  });
  useEffect(() => {
    if (gone) leave();
  }, [gone]);
}
